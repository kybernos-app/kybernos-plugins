// ── Kybernos Cloud — menu entry + profile card (client half) ────────────
//
// A button in the bottom bar of the sidebar (slot `sidebar.footer.action`,
// next to Settings) that opens a card with three states:
//   1. signed out  → « Connect Kybernos Cloud » (device code flow);
//   2. pairing     → code to copy + opens the activation page;
//   3. connected   → profile (email, name, plan, workspaces + number of kybers,
//                    device, session state) + refresh / reconnect /
//                    sign out.
//
// No secret passes through here: the card only talks to the local routes
// /kybernos-cloud/*, which alone hold the `kys-…` token (0600 file,
// ~/.dsh/kybernos-cloud.json). The password is typed in the BROWSER,
// on the page served by Kybernos — never here.
window.__ModuleLoader__.load(((m) => {
  // A fault here disables this plugin, never the page (AGENTS.md rule 2; test-client-factory-guard.mjs).
  const make = m.factory
  const off = (e) => { try { console.error('[' + m.id + '] load failed: plugin disabled, GUI preserved', e) } catch (e2) { /* no console */ } }
  m.factory = (...given) => {
    try {
      const made = make(...given)
      const start = made.apply
      if (typeof start === 'function') made.apply = function (...ctx) { try { return start.apply(this, ctx) } catch (e) { off(e) } }
      return made
    } catch (e) { off(e); return { apply () { /* disabled after a load error */ } } }
  }
  return m
})({
  id: '@local/kybernos-cloud',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
    const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
    // Inside the Kybernos phone app (user agent `KybernosHost/<v> (ios|android)`) the app offers no sign-up (store rules, kybernos-host/STORES.md item 6): the footer says "Sign in" only.
    const inPhoneApp = typeof navigator !== 'undefined' && /\bKybernosHost\/\S+ \((ios|android)\)/.test(String(navigator.userAgent))
    // What the phone's shell says it can open (`KybernosCaps/<list>` in the user agent, docs/dev/kaby-mode-shell-contract.md §1b). `signin` (§1c): the shell has its own sign-in door, `kybernos://signin`.
    const shellCan = (name) => {
      try {
        if (inPhoneApp !== true) return false
        const m = /(?:^|\s)KybernosCaps\/([a-z][a-z0-9,-]{0,63})(?=\s|$)/.exec(String(navigator.userAgent))
        return m !== null && m[1].split(',').indexOf(name) >= 0
      } catch (e) { return false }
    }
    // The app's own sign-in screen (e-mail, then the mailed code) signs in to the APP's server only: the built-in one, or the one a test build forces
    // (`source: 'env'`). For any other server the engine's code card stays: it signs in to the server the engine is on, so no token goes anywhere else.
    const onAppServer = (server, source) => source === 'env' || server === null || server === undefined || server.id === undefined || server.id === 'kybernos-cloud'
    // The signed-out phone's padlocks (Step 6 part 3). Which rows of the drawer are locked while nobody is signed in is the locked Simple preset's business (`options.padlock` of the Theme plugin,
    // read through `window.__KB_THEME_LOCKED__`, only in Kaby mode: the html class `kb-kaby`); this bundle knows whether somebody is signed in, so it draws the padlock and the sheet. No list, an
    // unreadable preset, or Kaby mode off = no padlock, and the drawer is exactly the full app's. Only the rows that have a sentence below can be locked.
    const PADLOCK_ROWS = Object.freeze(['tasks', 'connectors'])
    const padlockRows = () => {
      try {
        if (typeof document === 'undefined' || !document.documentElement.classList.contains('kb-kaby')) return []
        const l = window.__KB_THEME_LOCKED__
        const o = l !== undefined && l !== null && typeof l.options === 'function' ? l.options('locked-simple') : null
        const list = o !== null && typeof o === 'object' && Array.isArray(o.padlock) ? o.padlock : []
        return PADLOCK_ROWS.filter((id) => list.indexOf(id) >= 0)
      } catch (e) { return [] }
    }
    const PADLOCK_ICON = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect width='18' height='11' x='3' y='11' rx='2'/><path d='M7 11V7a5 5 0 0 1 10 0v4'/></svg>"
    const PADLOCK_CSS = (() => {
      const mask = 'url("data:image/svg+xml,' + encodeURIComponent(PADLOCK_ICON) + '") center / contain no-repeat'
      return PADLOCK_ROWS.map((id) => 'html[data-kb-padlock~="' + id + '"] [data-kb-row="' + id + '"]').map((row) => row + '{position:relative}\n' + row + '::after{content:"";position:absolute;inset-inline-end:14px;top:50%;width:16px;height:16px;margin-top:-8px;background:currentColor;opacity:.62;pointer-events:none;-webkit-mask:' + mask + ';mask:' + mask + '}').join('\n')
    })()

    // Same local contract as kybernos-plugin: insert(css) → dispose.
    const styles = (() => {
      const tags = new Set()
      return {
        insert(css) {
          if (typeof css !== 'string') throw new Error('styles.insert(css) needs a CSS string')
          const tag = document.createElement('style')
          tag.dataset.plugin = '@local/kybernos-cloud'
          tag.textContent = css
          document.head.append(tag)
          tags.add(tag)
          return () => { tags.delete(tag); tag.remove() }
        },
        get count() { return tags.size },
        dispose() { for (const tag of tags) tag.remove(); tags.clear() },
      }
    })()

    const DICT = {
      fr: {
        menu: 'Kybernos Cloud',
        connectorAskWaiting: 'En attente d’approbation',
        connectorAskReject: 'Refuser',
        connectorAskAllow: 'Autoriser une fois',
        connectorAskAllowTurn: 'Autoriser pour ce tour',
        subtitle: 'Connecte cette appli à ton compte Kybernos.',
        connect: 'Connecter Kybernos Cloud',
        pairingTitle: 'Appairage en cours',
        pairingBody: 'Ouvre la page d\'activation : le code est copié, colle-le là-bas pour confirmer. Kybernos se connectera tout seul.',
        openPage: 'Ouvrir la page d\'activation',
        copyCode: 'Copier le code',
        copied: 'Code copié',
        cancel: 'Annuler la demande',
        waiting: 'En attente de ta confirmation dans le navigateur…',
        connected: 'Connecté',
        email: 'Email',
        plan: 'Formule',
        // DSH already says « Teams » (AI Teams): the same word here, not two
        // vocabularies for the same thing.
        workspaces: 'Teams',
        kybers: 'AI Agent Teams',
        // ── the workspace: the footer row becomes a selector, and its page ──
        spaceTitle: 'Équipe',
        wsSwitchTitle: 'Changer d\'équipe',
        wsPageTitle: 'Équipe',
        wsPersonal: 'Personnel',
        wsNewTitle: 'Créer une équipe',
        wsNewName: 'Nom de l\'équipe',
        wsNewCreate: 'Créer',
        wsNewHosted: 'Créer dans Kybernos',
        wsNewErr: 'Le serveur a refusé de créer l\'équipe.',
        wsNewIntro: 'Une équipe est un lieu partagé pour tes agents, tes conversations et tes membres. Elle démarre sans formule : tu en choisis une après l\'avoir créée.',
        wsNewNoPlan: '« {name} » est créée, sans formule pour l\'instant. Tu es toujours dans « {here} ».',
        // Joining with an invitation link (the row under « Créer une équipe »).
        joinRow: 'Rejoindre avec un lien d\'invitation',
        joinIntro: 'Colle le lien reçu par e-mail, ou seulement le code qu\'il contient.',
        joinField: 'Lien d\'invitation ou code',
        joinCheck: 'Vérifier',
        joinChecking: 'Vérification…',
        joinCancel: 'Annuler',
        joinAccept: 'Rejoindre l\'équipe',
        joinAccepting: 'Ajout à l\'équipe…',
        joinWho: '{inviter} t\'a invité à rejoindre « {team} » en tant que {role}.',
        joinWhoAnon: 'Tu es invité à rejoindre « {team} » en tant que {role}.',
        joinSentTo: 'Invitation envoyée à {email}.',
        joinMismatch: 'Elle a été envoyée à {invited} et tu es connecté en tant que {email} : le serveur ne l\'accepte que pour le compte qui possède cette adresse.',
        joinOtherHost: 'Ce lien vient de {link} ; ton serveur actif est {active}.',
        joinEmpty: 'Colle le lien ou le code de l\'invitation.',
        joinJunk: 'Ce n\'est ni un lien d\'invitation, ni son code.',
        joinNotInvitation: 'Ce lien n\'est pas celui d\'une invitation : il doit finir par /invitations/accept?token=…',
        joinNoToken: 'Ce lien d\'invitation est coupé : le code manque. Copie-le en entier depuis l\'e-mail.',
        joinGone: 'Cette invitation ne peut pas être utilisée. Elle a peut-être expiré, déjà servi ou été retirée, ou elle est destinée à un autre compte que le tien. Demande-en une nouvelle à la personne qui t\'a invité, ou connecte-toi avec l\'adresse à laquelle elle a été envoyée.',
        joinSeats: 'L\'équipe n\'a plus de place libre pour le moment. Le lien reste valable : demande à son propriétaire de faire de la place, puis réessaie.',
        joinBusy: 'Trop d\'essais pour le moment. Attends un peu, puis réessaie.',
        joinDown: 'Le serveur est injoignable. Vérifie ta connexion, puis réessaie.',
        joinSignedOut: 'Tu n\'es plus connecté : reconnecte-toi, puis réessaie.',
        joinFailed: 'Ça n\'a pas abouti. Tu peux finir dans ton navigateur.',
        joinBrowser: 'Ouvrir dans le navigateur',
        joinNoPlan: 'Tu as rejoint « {name} », qui n\'a pas encore de formule. Tu es toujours dans « {here} ».',
        planNone: 'Aucune formule',
        trialDays: 'Essai gratuit : {n} jours restants',
        trialOneDay: 'Essai gratuit : 1 jour restant',
        trialLastDay: 'Essai gratuit : dernier jour',
        trialOn: 'Essai gratuit',
        suTrialEnds: 'Il se termine le {date}. Rien n’est prélevé sans ton accord.',
        extra: 'Budget extra',
        extraNone: 'Aucun — demande à un propriétaire ou à un admin',
        extraShare: '{pct} utilisés sur {cap} · {left} restants',
        extraShareHint: 'Ce que les recharges de l’équipe peuvent payer pour toi sur 30 jours, au-delà de ta part du plan. Utilisé : Modèles {models} · Cloud {cloud} · Connecteurs {connectors}',
        pctSaid: '{pct}\u00a0%',
        runOnTitle: 'Où tourne le travail',
        runOnHere: 'Ce poste',
        runOnHereSub: 'Le travail tourne sur la machine locale.',
        runOnAwake: 'Cloud Computer · éveillé — la tâche y tourne.',
        runOnAsleep: 'Cloud Computer · en veille — il se réveille pour la tâche.',
        runOnWinding: 'Cloud Computer · se met en veille.',
        runOnWaking: 'Cloud Computer · en préparation, pas encore prêt.',
        runOnOff: 'Cloud Computer · indisponible pour le moment.',
        runOnPaidOnly: 'Disponible avec un abonnement',
        runOnBeta: 'Bêta',
        runOnWhere: 'Où travaille Kaby ?',
        runOnModeLocal: 'Ce Mac',
        runOnModeLocalSub: 'Kaby travaille sur ce Mac',
        runOnModeHybrid: 'Hybride',
        runOnModeHybridSub: 'Le Mac pilote, le cloud exécute les tâches lourdes',
        runOnModeCloud: 'Cloud autonome',
        runOnModeCloudSub: 'Le cloud prend en charge la mission complète',
        runOnPlain: 'En clair :',
        runOnExample: 'Exemple :',
        runOnLocalPlain: 'Garde le Mac éveillé. Le modèle d’IA choisi peut être en ligne.',
        runOnLocalExample: '« Résume ces 12 PDF » → Kaby prépare le tableau ici, sans ordinateur distant.',
        runOnHybridPlain: 'Kaby coordonne sur ce Mac et confie les tâches lourdes au cloud. Garde le Mac éveillé.',
        runOnHybridExample: '« Résume ces 12 PDF » → Kaby trie ici, {d} résume les PDF sélectionnés, puis Kaby assemble le tableau ici.',
        runOnCloudPlain: '{d} prend le relais. Ferme le Mac seulement après confirmation du départ.',
        runOnCloudExample: '« Résume ces 12 PDF » → {d} prépare le tableau, même si le Mac est fermé.',
        runOnMachine: 'Ordinateur cloud',
        runOnNoMachine: 'Aucun ordinateur disponible',
        runOnDetails: 'Détails techniques · schéma',
        runOnMacYes: 'Mac requis : oui',
        runOnMacNo: 'Mac requis : non après acceptation',
        runOnAutoTitle: 'Pilote automatique',
        runOnGoal: 'Préparer un objectif',
        runOnGoalHint: 'Complète ton objectif après /goal et envoie le message. Le bandeau permet de suspendre ou reprendre la mission.',
        runOnGoalBlocked: 'Le champ contient déjà une commande ou un envoi en cours. Termine-le d’abord : ton brouillon n’a pas été modifié.',
        runOnErrSession: 'Cette conversation n’est pas prête. Réessaie dans un instant.',
        runOnErrChoice: 'Ce choix n’a pas pu être appliqué. Vérifie l’ordinateur choisi.',
        runOnErrGeneric: 'Enregistrement impossible. Réessaie.',
        planChoose: 'Choisir une formule',
        profCompte: 'Compte',
        profParrain: 'Parrainage',
        profAssets: 'Ressources',
        profApparence: 'Clair ou sombre',
        menuDisplay: 'Thème',
        menuDisplaySimple: 'Simple',
        menuDisplayComplete: 'Complet',
        menuThemeRefused: 'Le thème n’a pas changé. Réessaie.',
        menuLanguage: 'Langue',
        profLogout: 'Se déconnecter',
        spaceMark: 'actif',
        spaceUnknown: 'Équipe inconnue — rien n\'a été changé.',
        models: 'Modèles',
        // DSH chats → webapp (session directory, metadata only)
        // Account memory (cloud feature #2)
        reconnect: 'Se reconnecter',
        disconnect: 'Se déconnecter',
        revokedTitle: 'Reconnexion requise',
        revokedBody: 'Cette session a été révoquée depuis Kybernos.',
        errorTitle: 'Connexion impossible',
        errNet: 'L’appli ne joint pas le serveur Kybernos. Vérifie la connexion, puis réessaie.',
        errBusy: 'Trop de tentatives en peu de temps. Attends une minute, puis réessaie.',
        errStart: 'Le serveur Kybernos n\'a pas accepté la demande de connexion. Réessaie dans un instant.',
        errProfile: 'Ton compte n\'a pas pu être lu à l\'instant. Réessaie dans un instant.',
        errUnreadable: 'Le serveur a répondu quelque chose que Kybernos ne comprend pas. Réessaie ; si cela dure, vérifie l\'adresse du serveur.',
        pairingExpires: 'Code valable jusqu\'à',
        pairingDenied: 'La connexion a été refusée dans le navigateur. Recommence si c\'était une erreur.',
        pairingExpired: 'Le code a expiré avant d\'être confirmé. Recommence.',
        retry: 'Réessayer',
        close: 'Fermer',
        none: '—',
        loading: 'Chargement…',
        footHint: 'Connecte-toi pour synchroniser tes sessions et appareils.',
        footConnect: 'Se connecter',
        footPairing: 'Appairage en cours : confirme le code dans le navigateur.',
        footPairingAction: 'Voir le code',
        footPairDenied: 'Connexion refusée',
        footPairExpired: 'Code expiré',
        footSignInAgain: 'Se reconnecter',
        footEnded: 'Ta session est terminée',
        sessionEnded: 'Ta session est terminée : le serveur ne reconnaît plus cet appareil. Reconnecte-toi pour continuer.',
        footUnreadable: 'Session impossible à lire',
        sessionUnreadable: 'Le fichier de connexion de cette appli n\'a pas pu être lu (il est abîmé ou illisible), donc elle te croit déconnecté. Reconnecte-toi pour continuer.',
        // ── Footer rework (30/09, « Open menu » mockup) ──
        notifTitle: 'Notifications',
        notifEmpty: 'Rien de neuf pour l’instant.',
        notifClear: 'Tout effacer',
        notifDismiss: 'Écarter',
        menuPlanCta: 'Voir les abonnements',
        menuUsageLimits: 'Limites d’usage',
        menuWebsite: 'Site web',
        menuHelp: 'Aide',
        menuUpdate: 'Mise à jour disponible',
        menuUpdateGo: 'Installer',
        menuFeedback: 'Envoyer un retour',
        menuSettingsApp: 'Réglages',
        menuTeamsSettings: 'Réglages d\'équipe',
        quotaPayment: 'Le dernier paiement de {name} a échoué : les appels IA sont suspendus jusqu\'à son règlement.',
        quotaPaymentAdmin: ' Règle-le dans Facturation.',
        quotaYourPlan: 'ton offre',
        quotaPaymentMember: ' Demande à un propriétaire ou à un admin de {name}.',
        quotaUsedUp: '{pct}\u00a0% de ton quota de {window}{cap} est utilisé — il revient {when}.',
        quotaNoAllowance: 'Ton budget est fini — cette offre n’en comprend pas chaque mois.',
        quotaNoAllowanceCap: 'Un plafond fixé dans {name} ne te laisse aucun quota.',
        quotaUsedUpTeam: '{pct}\u00a0% du quota de {window} de {name} est utilisé — il revient {when}.',
        quotaNear: '{pct}\u00a0% de ton quota de {window}{cap} est utilisé.',
        quotaNearTeam: '{pct}\u00a0% du quota de {window} de {name} est utilisé.',
        quotaCap: ' (un plafond fixé dans {name})',
        quotaBackMin: 'dans environ {n}\u00a0min',
        quotaBackHours: 'dans environ {n}\u00a0h',
        quotaBackDays: 'dans environ {n}\u00a0jours',
        quotaBackUnknown: 'à mesure que l\'usage ancien sort de cette fenêtre, et il est entier {window} après ton dernier appel',
        quotaMoreSolo: ' Prends une offre plus grande ou ajoute du budget pour continuer maintenant.',
        quotaMoreSoloWait: ' Prends une offre plus grande pour continuer maintenant, ou attends.',
        rowNoAdapter: 'Ce modèle vient de ton compte Kybernos, et cette appli n\'y est plus connectée. Reconnecte-toi pour l\'utiliser.',
        rowPhoneNoProcess: 'Cette action a besoin d’un programme externe qui ne peut pas tourner sur ce téléphone. Connecte ou choisis un ordinateur Kybernos distant ou cloud pour l’exécuter.',
        rowPhoneConnectComputer: 'Connecter un ordinateur',
        rowTeamGone: 'Tu n\'es plus dans l\'équipe à laquelle ce chat était facturé, donc le message n\'est pas parti. Kybernos met tes équipes à jour : renvoie-le dans un instant.',
        rowTeamGoneNow: 'Tu n\'es plus dans l\'équipe à laquelle ce chat était facturé, donc le message n\'est pas parti. Kybernos est maintenant dans {name} : renvoie-le.',
        rowRouteStale: 'Tes messages seraient facturés à {name}. Réessaie.',
        rowProviderNotAccepted: 'Le fournisseur de ce modèle doit d’abord être accepté pour ton compte ou ton équipe. Ce n’est pas une clé invalide, et rien n’a été facturé. Un propriétaire ou un administrateur l’accepte une fois dans Fournisseurs et modèles IA, ou choisis un autre modèle.',
        rowProviderNotAcceptedOpen: 'Ouvrir les fournisseurs',
        rowConnectionCut: 'La connexion au modèle a été coupée avant la fin de la réponse. Ce qui a déjà été fait est gardé. Vérifie ta connexion internet (ou que ton modèle local est lancé), puis envoie « Continue ».',
        rowTooDearForBudget: 'Avec ce modèle, cette demande coûte plus que ce qui reste de ton budget : rien n’a été dépensé. Renvoie-la avec un modèle moins cher (en mode Auto, il est choisi tout seul) ou dans une conversation plus courte.',
        rowNoBudgetConfigured: 'Aucun budget n’est configuré pour ton compte dans cette équipe : rien n’a été dépensé. Demande à un administrateur d’en définir un.',
        rowTeamLeft: 'Tu n\'es plus dans cette équipe, donc le message n\'est pas parti. Cette fenêtre reste liée à cette équipe : ouvre Personal pour continuer.',
        rowTeamLeftOpen: 'Ouvrir Personal',
        teamLeftName: 'Équipe quittée',
        rowRetryDown: 'Le serveur Kybernos « {name} » ({host}) ne répond pas : l’appli continue d\'essayer',
        quotaNoPlan: '{name} n\'a pas encore de formule : personne ne peut y utiliser les modèles.',
        quotaNoPlanAdmin: ' Choisis-en une pour les activer.',
        quotaNoPlanMember: ' Demande à un propriétaire ou à un admin de {name} d\'en choisir une.',
        quotaMoreAdmin: ' Ajoute du budget ou relève le plafond sur le site.',
        quotaMoreMember: ' Demande plus de budget à un propriétaire ou à un admin de {name}.',
        quotaMoreAdminWait: ' Passe à une offre plus grande ou relève le plafond sur le site, ou attends.',
        quotaMoreMemberWait: ' Demande à un propriétaire ou à un admin de {name} de changer de formule ou de relever le plafond, ou attends.',
        quotaOpenConsole: 'Ouvrir la page de l’offre',
        quotaClose: 'Fermer',
        quotaWorkspace: 'cette équipe',
        quotaHours: '{n} heures',
        quotaDays: '{n} jours',
        quotaMinutes: '{n} minutes',
        quotaHours1: '1 heure',
        quotaDays1: '1 jour',
        quotaMinutes1: '1 minute',
        quotaBackDays1: 'dans environ 1\u00a0jour',
        roleOwner: 'Propriétaire',
        roleAdmin: 'Admin',
        roleMember: 'Membre',
        spaceMembers: '{n} membres',
        spaceMembers1: '1 membre',
        spaceKindPersonal: 'Personnel',
        spaceKindTeam: 'Équipe',
        spacePrivate: 'privé',
        spaceShared: 'partagé',
        spaceSwitching: 'Changement en cours…',
        accountRowUsed: '{pct} % utilisés',
        teamDshStarting: 'Démarrage…',
        teamDshFailed: 'Impossible d\'ouvrir {name} pour le moment. Réessaie dans un instant.',
        teamDshPhone: 'Les équipes ne sont pas encore disponibles sur le téléphone.',
        padlockTasksTitle: 'Les automatisations demandent un compte',
        padlockTasksText: 'Connecte-toi pour programmer des automatisations.',
        padlockAppsTitle: 'Les apps demandent un compte',
        padlockAppsText: 'Connecte-toi pour relier tes apps.',
        padlockSignIn: 'Se connecter',
        padlockLater: 'Pas maintenant',
        teamDshReady: '{name} est prête dans sa propre fenêtre.',
        teamDshOpen: 'Ouvrir',
        winTeam: 'Équipe',
        winYou: 'Toi',
        winAllowance: 'Quota',
        winLast: 'Sur {window}',
        winBack: 'Revient {when}',
        winFull: 'Épuisé',
        winNone: 'Aucun quota',
        winPayment: 'Paiement échoué',
        winUsed: '{pct}\u00a0% utilisé',
        planManage: 'Gérer',
        planAddBudget: 'Ajouter du budget',
        cueMemory: 'Mémoire d\'équipe',
        cueMemoryOff: 'Mémoire d\'équipe · perso coupée',
        cueMemoryTip: 'Cette équipe utilise ses leçons partagées.',
        cueMemoryOffTip: 'Ta mémoire personnelle n\'est pas utilisée dans une équipe : tes notes privées n\'atteignent jamais tes collègues. Seules les leçons partagées avec l\'équipe servent ici.',
        cueFolder: 'Dossier {name}',
        cuePlaceholder: 'Écrire à {name}…',
        cueHeading: 'Sur quoi travaille {name} ?',
        kyModelsCount1: '1 modèle · formule {plan}',
        mfaBlockedShort: 'Second facteur requis',
        mfaBlockedLong: '{name} demande un second facteur à ses membres et tu n\'en as pas : active-en un dans ton compte Kybernos (Sécurité), puis recharge.',
        mfaGraceShort: 'Second facteur d\'ici le {date}',
        mfaGraceLong: '{name} demande un second facteur à ses membres : active-en un dans ton compte Kybernos (Sécurité) avant le {date}, ensuite l\'équipe te sera fermée.',
        // ── Account tab: editable profile fields (as in the webapp) ──
        // ── « Data & privacy » tab (30/09 evening) ──
        themeLight: 'Clair',
        themeDark: 'Sombre',
        themeSystem: 'Système',
        // ── One-button footer, menus, « Upgrade » dialog ──
        footSignInUp: 'Se connecter / Créer un compte',
        footSyncSub: 'Sync de tes sessions',
        suTitle: 'Mon abonnement',
        suPlanWord: 'Abonnement',
        suCardWord: 'Carte',
        suLoading: 'Chargement…',
        suOpenWeb: 'Ouvrir la page du compte',
        suUnsupported: 'Ton serveur ne sait pas encore faire ça dans l’app. Passe par la page du compte.',
        suErrNetwork: 'Le serveur ne répond pas.',
        suErrDisabled: 'Ce serveur ne vend pas d’abonnement.',
        suErrForbidden: 'Ton compte n’a pas le droit de gérer cet abonnement.',
        suErrRate: 'Trop de demandes. Attends une minute.',
        suErrProvider: 'Le service de paiement ne répond pas. Réessaie dans un instant.',
        suErrPastDue: 'Un paiement est en retard : mets d’abord ta carte à jour.',
        suErrBusy: 'Un changement est déjà en cours. Réessaie dans un instant.',
        suErrNone: 'Il n’y a plus d’abonnement en cours.',
        suErrElsewhere: 'Cet abonnement se gère là où il a été acheté.',
        suErrTeam: 'L’abonnement d’une équipe se gère sur le site.',
        suErrEnded: 'Ta connexion a pris fin. Reconnecte-toi.',
        suErrFailed: 'Quelque chose a mal tourné. Réessaie.',
        suFree: 'Gratuit',
        suFreeLine: 'Tu ne paies rien.',
        suSeePlans: 'Voir les abonnements',
        suAddBudget: 'Ajouter du budget',
        suName: '{name}',
        suPerMonth: '{name} · {price} par mois',
        suPerYear: '{name} · {price} par an',
        suAmount: '{amount}',
        suBoughtApple: 'Acheté sur l’App Store : change-le ou arrête-le sur ton iPhone.',
        suBoughtGoogle: 'Acheté sur Google Play : change-le ou arrête-le sur ton téléphone Android.',
        suGranted: 'Offert : rien à faire de ton côté.',
        suNextPayment: 'Prochain paiement : {amount} le {date}',
        suNextOn: 'Prochain paiement le {date}',
        suActiveUntil: 'Actif jusqu’au {date}',
        suChange: 'Changer d’offre',
        suStopsOn: '{name} s’arrête le {date}',
        suStops: '{name} va s’arrêter',
        suNoMoreCharge: 'Tu ne seras plus prélevé.',
        suResume: 'Reprendre {name}',
        suRefused: 'Paiement refusé',
        suRefusedPaused: 'Paiement refusé : Kaby est en pause',
        suRefusedBefore: 'Mets ta carte à jour avant le {date}, sinon tu passes en Gratuit.',
        suRefusedNow: 'Mets ta carte à jour, sinon tu passes en Gratuit.',
        suRefusedFree: 'Paiement refusé : tu es passé en Gratuit',
        suRefusedBack: 'Mets ta carte à jour pour retrouver {name}.',
        suUpdateCard: 'Mettre à jour ma carte',
        suWaiting: 'En attente de paiement',
        suCard: 'Carte bancaire',
        suCardNumber: '{brand} •••• {last4}',
        suEdit: 'Modifier',
        suInvoices: 'Factures',
        suLastInvoice: 'Dernière : {amount}, {date}',
        suSee: 'Voir',
        suStopRow: 'Arrêter l’abonnement',
        suStopRowSub: 'Tu gardes {name} jusqu’à la date payée',
        suStop: 'Arrêter',
        suUsage: 'Ton usage',
        suUsageSub: '30 derniers jours. Le budget revient petit à petit.',
        suUsageUnread: 'Impossible de lire ton usage pour l’instant.',
        suNoBudget: 'Aucun budget pour l’instant.',
        suPotModels: 'IA',
        suPotCloud: 'Ordinateur en ligne',
        suPotConnectors: 'Apps reliées',
        suUsedPct: '{pct}\u00a0% utilisés',
        suPotOver: 'Fini pour le moment.',
        suPotOverBack: 'Fini. Il revient à partir du {date}.',
        suPotPaused: 'En pause un moment.',
        suPotPausedUntil: 'En pause jusqu’au {date}.',
        suPotAdded: 'Le budget ajouté paie la suite.',
        suAdded: 'Budget ajouté',
        suNextExpiry: 'Prochaine échéance : {date}',
        suGift: 'Budget offert',
        suNoShare: '—',
        suGiftOver: 'fini',
        suUntil: 'Jusqu’au {date}',
        suDelete: 'Supprimer mon compte',
        suDeleteStoreApple: 'Arrête d’abord l’abonnement sur ton iPhone',
        suDeleteStoreGoogle: 'Arrête d’abord l’abonnement sur Google Play',
        suDeleteButton: 'Supprimer',
        suStopAsk: 'Arrêter {name} ?',
        suStopNoPay: 'Tu ne paieras plus l’abonnement.',
        suStopKeepUntil: 'Tu gardes {name} jusqu’au {date}.',
        suStopKeep: 'Tu gardes {name} jusqu’à la date payée.',
        suStopThenFree: 'Ensuite tu passes en Gratuit. Tes discussions restent.',
        suStopNowEnds: 'L’abonnement s’arrête tout de suite.',
        suStopNowFree: 'Tu passes en Gratuit. Tes discussions restent.',
        suStopNowInvoice: 'La facture en attente ne sera pas prélevée.',
        suStopKeepBudget: 'Le budget que tu as ajouté reste utilisable jusqu’à sa date.',
        suStopComputer: 'En Gratuit, un ordinateur en ligne qui ne sert pas peut être effacé avec ses fichiers.',
        suStopYes: 'Oui, arrêter',
        suKeep: 'Garder {name}',
        suPageOpened: 'La page s’est ouverte dans ton navigateur.',
        suPageHere: 'Ouvrir la page',
        menuSignup: 'Créer un compte',
        // ── The e-mail sign-in page ──
        siTitle: 'Connecte-toi ou crée ton compte',
        siSub: 'Un seul compte pour ordinateur et téléphone. Essai sans carte bancaire.',
        siGoogle: 'Continuer avec Google',
        siApple: 'Continuer avec Apple',
        siSoon: 'Bientôt',
        siOr: 'ou',
        siEmail: 'Ton e-mail',
        siContinue: 'Continuer',
        siSending: 'Envoi du code…',
        siCodeHint: 'On t’envoie un code à 6 chiffres. Pas de mot de passe.',
        siGoOnBoth: 'En continuant, tu acceptes les {terms} et la {privacy}.',
        siGoOnTerms: 'En continuant, tu acceptes les {terms}.',
        siGoOnPrivacy: 'En continuant, tu acceptes la {privacy}.',
        siYesBoth: 'Tu acceptes les {terms} et la {privacy}.',
        siYesTerms: 'Tu acceptes les {terms}.',
        siYesPrivacy: 'Tu acceptes la {privacy}.',
        siTermsLink: 'Conditions d’utilisation',
        siPrivacyLink: 'Politique de confidentialité',
        siCodeTitle: 'Vérifie tes e-mails',
        siCodeSent: 'On a envoyé un code à 6 chiffres à',
        siCodeLabel: 'Code à 6 chiffres',
        siChecking: 'Vérification du code…',
        siResendIn: 'Renvoyer un code dans {n} s',
        siResend: 'Renvoyer un code',
        siResent: 'Un nouveau code est en route.',
        siWrongAddress: 'Mauvaise adresse ?',
        siLastStep: 'Une dernière étape',
        siForAccount: 'Pour créer ton compte avec',
        siAccept: 'Accepter et continuer',
        siTermsMissing: 'Les conditions ne se chargent pas.',
        siCancel: 'Annuler',
        siSecondTitle: 'Encore un code',
        siSecondSub: 'Ton compte a une double sécurité. Tape les 6 chiffres de ton application de sécurité.',
        siBackupSub: 'Tape un de tes codes de secours.',
        siBackupLabel: 'Code de secours',
        siUseBackup: 'Utiliser un code de secours',
        siUseApp: 'Utiliser mon application de sécurité',
        siBrowser: 'Te connecter avec ton navigateur',
        siBack: 'Retour',
        siDone: 'C’est bon, tu es connecté.',
        siNewDone: 'C’est bon, ton compte est prêt.',
        siBadEmail: 'Cette adresse ne semble pas correcte.',
        siWrong: 'Ce code n’est pas bon. Il te reste {n} essais.',
        siWrongLast: 'Ce code n’est pas bon. Il te reste 1 essai.',
        siWrongPlain: 'Ce code n’est pas bon.',
        siTooMany: 'Trop d’essais ratés. Demande un nouveau code.',
        siExpired: 'Ce code a expiré. Demande un nouveau code.',
        siRate: 'Trop de demandes. Attends une minute, puis réessaie.',
        siClosed: 'Les inscriptions sont fermées pour le moment.',
        siLocked: 'Ce compte ne peut pas être utilisé pour le moment.',
        siStartAgain: 'Ça a pris trop de temps. Recommence.',
        siBusy: 'Une connexion est déjà en cours. Attends quelques secondes.',
        siOffline: 'Serveur injoignable. Vérifie ta connexion.',
        siFailed: 'Quelque chose a mal tourné. Réessaie.',
        menuSeePlans: 'Voir les offres',
        accountOpenFail: 'La page de ton compte n\'a pas pu s\'ouvrir. Réessaie dans un instant.',
        accountOpened: 'La page de ton compte s\'ouvre dans ton navigateur.',
        accountPopupBlocked: 'Ton navigateur a bloqué la page de ton compte. Autorise les fenêtres pop-up pour cette adresse, puis réessaie.',
        srvDownOpen: 'La page de ton compte n\'a pas pu s\'ouvrir : le serveur « {name} » ({host}) ne répond pas.',
        srvDownSignIn: 'Le serveur « {name} » ({host}) ne répond pas. Vérifie la connexion, ou choisis un autre serveur, puis réessaie.',
        srvSwitch: 'Changer de serveur',
        accountNeedsVerify: 'Confirme d\'abord ton adresse e-mail, puis réessaie.',
        paTitle: 'Choisis ton offre',
        paLoading: 'Chargement des offres…',
        paBack: 'Retour',
        paMonthly: 'Au mois',
        paYearly: 'À l’année',
        paSaving: '−{pct} %',
        paPeriod: 'Façon de payer',
        paMinor: 'Moins de 18 ans\u00a0? Demande à un parent de payer.',
        paFree: 'Gratuit',
        paFreeTag: 'Pour essayer',
        paFreeKey: 'Ta clé API (payée à part)',
        paFreeGift: '{amount} offerts une seule fois',
        paFreeGiftNote: '{days} jours, pour l’IA, les apps et l’ordinateur',
        paFreePhone: 'Le lien avec ton téléphone',
        paFreeStart: 'Commencer gratuitement',
        paFreeNow: 'Tu es en Gratuit\u00a0: {amount} offerts pendant {days} jours.',
        paFreeNowPlain: 'Tu es en Gratuit.',
        paFreeAlso: 'Gratuit\u00a0: {amount} offerts pendant {days} jours.',
        paTagPlus: 'Pour tous les jours',
        paTagPro: 'Pour en faire plus',
        paTagStarter: 'Pour commencer',
        paTagMax: 'Un seul budget, pour tout',
        paPerMonth: '/ mois',
        paEachMonth: 'Payé chaque mois',
        paOnceAYear: '{total} en une fois, chaque année',
        paBudget: '{total} de budget chaque mois',
        paSplit: 'IA {models} · ordinateur {cloud} · apps {apps}',
        paSplitTel: 'IA {models} · ordinateur {cloud} · apps {apps} · téléphone {tel}',
        paPool: 'Un seul budget pour l’IA, les apps et le téléphone',
        paPoolLevels: 'Taille du budget',
        paComputer: 'Un ordinateur en ligne, dans la limite de son budget',
        paLimits: 'Des limites par 5 heures, jour et semaine',
        paTimes: 'Environ {times} fois plus de budget',
        paAllOf: 'Tout ce qu’il y a dans {name}',
        paChoose: 'Choisir {name}',
        paChooseYear: 'Choisir {name} · {total} par an',
        paCurrent: 'Ton offre actuelle',
        paOpening: 'Ouverture…',
        paMore: 'Besoin de plus\u00a0?',
        paRate: '{price} = {budget} de budget',
        paRateMonths: '{price} = {budget} de budget, valable {months} mois',
        paOther: 'Autre',
        paAdd: 'Ajouter',
        paIncluded: 'Le budget en $ est compris dans le prix\u00a0: tu ne le paies pas en plus.',
        paRenews: 'Renouvelé automatiquement. Pour arrêter\u00a0: menu du compte, «\u00a0Mon abonnement\u00a0».',
        paTaxIn: 'Taxes comprises',
        paTaxOut: 'Hors taxes',
        paInDollars: 'Voir les prix en dollars',
        paInEuros: 'Voir les prix en euros',
        paInOther: 'Voir les prix en {currency}',
        paNoSale: 'Ce serveur ne vend rien pour le moment.',
        paPastDue: 'Un paiement a été refusé. Règle-le d’abord.',
        paBoughtApple: 'Ton abonnement a été acheté dans l’App Store\u00a0: change-le là-bas.',
        paBoughtGoogle: 'Ton abonnement a été acheté dans Google Play\u00a0: change-le là-bas.',
        paGranted: 'Ton offre t’a été donnée\u00a0: il n’y a rien à payer.',
        paMine: 'Mon abonnement',
        paOnWeb: 'Ouvrir le site',
        paRetry: 'Réessayer',
        paTopTitle: 'Ajouter du budget',
        paTopText: '{price} payé = {budget} de budget, pour l’IA, l’ordinateur et les apps.',
        paTopWhen: 'Il prend le relais quand une limite de ton offre est atteinte.',
        paTopNow: 'Tu peux l’utiliser tout de suite.',
        paTopValid: 'Valable {months} mois.',
        paAmount: 'Montant',
        paCustom: 'Autre montant, de {min} à {max}',
        paCustomBad: 'Écris un nombre entier de {min} à {max}.',
        paPay: 'Payer {price}',
        paPayPlain: 'Payer',
        paStripe: 'La carte bancaire se tape sur la page Stripe.',
        paNoTopupSale: 'Ce serveur ne vend pas de budget en plus.',
        paWaitTitle: 'Il reste à payer',
        paWaitOpened: 'La page de paiement sécurisée (Stripe) s’est ouverte.',
        paWaitHere: 'Ouvre la page de paiement sécurisée (Stripe).',
        paWaitNothing: 'Rien n’est payé tant que tu n’as pas validé là-bas.',
        paOrderMonth: '{name} · {price} par mois',
        paOrderYear: '{name} · {price} par an',
        paOrderSplit: 'Chaque mois\u00a0: IA {models} · ordinateur {cloud} · apps {apps}',
        paOrderSplitTel: 'Chaque mois\u00a0: IA {models} · ordinateur {cloud} · apps {apps} · téléphone {tel}',
        paOrderPool: 'Chaque mois\u00a0: {total} de budget, pour tout',
        paOrderTopup: '{budget} de budget · {price}',
        paOrderOnce: 'Payé une seule fois',
        paCheck: 'J’ai payé\u00a0: vérifier',
        paChecking: 'Vérification…',
        paOpenPage: 'Ouvrir la page de paiement',
        paReopen: 'Rouvrir la page',
        paReopenPay: 'Rouvrir la page de paiement',
        paCancel: 'Annuler',
        paCancelling: 'Annulation…',
        paOnce: 'La page de paiement reste ouverte 35 minutes\u00a0: ne paie qu’une fois.',
        paNotYetTitle: 'On ne voit pas encore ton paiement',
        paNotYetText: 'Si tu viens de payer, attends une minute puis vérifie encore.',
        paNotYetOnce: 'Si tu as déjà validé, ne paie pas une deuxième fois.',
        paCheckAgain: 'Vérifier encore',
        paReopened: 'La page de paiement s’ouvre dans ton navigateur.',
        paCantReopen: 'La page de paiement ne peut plus être rouverte. Vérifie si ton paiement est passé.',
        paDoneSub: 'C’est payé\u00a0: tu es en {name}',
        paDoneSubPlain: 'C’est payé',
        paDoneTopup: '{amount} ajoutés',
        paDoneTopupPlain: 'Budget ajouté',
        paRowEachMonth: 'Chaque mois',
        paOfBudget: '{total} de budget',
        paRowModels: 'dont IA',
        paRowCloud: 'dont ordinateur en ligne',
        paRowApps: 'dont apps reliées',
        paRowTel: 'dont téléphone',
        paRowNext: 'Prochain paiement',
        paOnDate: '{price} le {date}',
        paRowPaid: 'Payé',
        paRowUntil: 'Valable jusqu’au',
        paValue: '{value}',
        paDoneBack: 'Revenir à mon message',
        paDoneSee: 'Voir mon abonnement',
        paClosedTitle: 'Rien n’a été payé',
        paClosedText: 'La page de paiement est fermée.',
        paCancelledText: 'Le paiement est annulé.',
        paSeeOffers: 'Voir les offres',
        paGoneTitle: 'Paiement introuvable',
        paGoneText: 'Le serveur ne retrouve pas ce paiement. Si tu as payé, regarde «\u00a0Mon abonnement\u00a0».',
        paErrNetwork: 'Le serveur ne répond pas. Vérifie ta connexion, puis réessaie.',
        paErrUnsupported: 'L’achat dans l’app n’est pas encore possible avec ce serveur.',
        paErrDisabled: 'Ce serveur ne prend pas encore les paiements.',
        paErrForbidden: 'Ce compte ne peut pas payer ici.',
        paErrTeam: 'L’abonnement d’une équipe se gère sur le site.',
        paErrRate: 'Trop d’essais. Attends une minute, puis réessaie.',
        paErrProvider: 'Le service de paiement ne répond pas. Réessaie dans un instant.',
        paErrEnded: 'Ta connexion a pris fin. Reconnecte-toi.',
        paErrNoSpace: 'Ce compte ne peut rien acheter sur ce serveur.',
        paErrSubscribed: 'Tu as déjà un abonnement. Gère-le dans «\u00a0Mon abonnement\u00a0».',
        paErrCurrency: 'Ton compte paie dans une autre monnaie. Les prix sont maintenant affichés dans l’autre\u00a0: choisis à nouveau.',
        paErrNoTopup: 'Le budget en plus ne peut pas servir sur ce compte.',
        paErrRefused: 'Le serveur refuse cet achat. Vérifie ton choix, puis réessaie.',
        paErrFailed: 'Ça n’a pas marché. Réessaie.',
        paAskLevel: 'Passer en {name}\u00a0?',
        paAskYear: 'Payer {name} à l’année\u00a0?',
        paAskMonth: 'Payer {name} au mois\u00a0?',
        paRowToday: 'Débité aujourd’hui',
        paOnCard: '{price} (carte •••• {last4})',
        paRowThen: 'Ensuite',
        paEveryMonth: '{price} chaque mois',
        paEveryYear: '{price} chaque année',
        paRowNow: 'Dès maintenant',
        paEachMonthPrice: '{price} par mois',
        paEachYear: '{price} par an',
        paAskStops: 'Ton abonnement s’arrête le {date}\u00a0: ce changement ne le relance pas.',
        paKeep: 'Garder {name}',
        paKeepYear: 'Garder l’année',
        paKeepMonth: 'Garder le mois',
        paRenewalStopping: 'Ton abonnement s’arrête déjà le {date}. Après cette date, prends l’offre au mois.',
        paRenewalOn: 'Le passage au mois se fait à ton renouvellement, et ce serveur ne sait pas encore le programmer. Rien ne change\u00a0: ton offre annuelle continue jusqu’au {date}.',
        paRenewal: 'Le passage au mois se fait à ton renouvellement, et ce serveur ne sait pas encore le programmer. Rien ne change pour l’instant.',
        paRowFrom: 'À partir du {date}',
        paLaterLevel: 'Tu gardes {name} jusqu’au {date}, puis le changement s’applique. Rien n’est débité ni remboursé.',
        paLaterMonthly: 'Tu continues à payer à l’année jusqu’au {date}, puis au mois. Rien n’est débité ni remboursé.',
        paLaterPlain: 'Le changement s’applique à la fin de la période déjà payée. Rien n’est débité ni remboursé.',
        paLaterStopping: 'Ton abonnement s’arrête le {date}. Pour choisir la suite, reprends-le d’abord dans Mon abonnement.',
        paDoLater: 'Changer le {date}',
        paKeptYear: 'Ta facturation reste annuelle.',
        paDoYear: 'Passer à l’année',
        paDoMonth: 'Passer au mois',
        paDoLevel: 'Passer en {name}',
        paChangeNotNow: 'Ce changement n’est pas possible pour le moment. Rien n’a été débité.',
        paNoRefund: 'Le changement s’applique tout de suite. Ce que tu as déjà payé en {name} n’est pas remboursé.',
        paPayYear: 'Payer {price} et passer à l’année',
        paPayMonth: 'Payer {price} et passer au mois',
        paPayLevel: 'Payer {price} et passer en {name}',
        paChNone: 'Tu n’as plus d’abonnement. Choisis une offre.',
        paChElsewhere: 'Cet abonnement ne se gère pas ici.',
        paChPastDue: 'Un paiement a été refusé. Change d’abord ta carte.',
        paChSame: 'Tu as déjà cette offre.',
        paChBusy: 'Un changement est déjà en cours. Réessaie dans un instant.',
        paCodeLabel: 'Code promo',
        paCodeApply: 'Appliquer',
        paCodeInvalid: 'Ce code est inconnu, expiré ou déjà utilisé.',
        paChDeclined: 'Ta carte a été refusée. Rien n’a changé.',
        paChBank: 'Ta banque demande une confirmation qui ne peut pas se faire ici. Rien n’a changé. Essaie une autre carte.',
        paChUnsupported: 'Changer d’offre n’est pas encore possible avec ce serveur.',
        paChRefused: 'Ce changement ne se fait pas ici.',
        paChUnknown: 'La réponse n’est pas arrivée\u00a0: le changement est peut-être fait. Regarde ton abonnement avant de recommencer.',
        paChPreviewFailed: 'Impossible de calculer le montant. Réessaie.',
        paRecalc: 'Le montant a été recalculé. Vérifie avant de continuer.',
        paCalculating: 'Calcul du montant…',
        paChanging: 'Changement…',
        paChCard: 'Changer de carte',
        paChLook: 'Voir mon abonnement',
        paChStopping: 'Ton abonnement s’arrête à la fin de sa période. Reprends-le d’abord, puis choisis la suite.',
        paDoneChange: 'C’est fait\u00a0: tu es en {name}',
        paDoneLater: 'C’est fait\u00a0: tu passes en {name} le {date}',
        bgAdd: 'Ajouter du budget (dès {price})',
        bgKey: 'Utiliser ma clé API (payée à part)',
        bgGiftOver: 'Ton budget offert est fini',
        bgNone: 'Ton budget est fini',
        bgOverText: 'Pour continuer, prends un abonnement ou ajoute du budget.',
        bgLowPct: 'Tu as utilisé {pct}\u00a0% de ton budget offert.',
        bgLowText: 'Pour continuer ensuite, choisis une offre ou ajoute du budget.',
        bgLater: 'Plus tard',
        bgPaused: 'Petite pause\u00a0: beaucoup d’usage en peu de temps',
        bgPausedAt: 'Kaby revient tout seul à {time}.',
        bgPausedUntil: 'Kaby revient tout seul le {date}.',
        bgPausedText: 'Kaby revient tout seul un peu plus tard.',
        bgOut: 'Ton budget IA est fini',
        bgOutBack: 'Il commence à revenir le {date}.',
        bgOutText: 'Il ne revient pas tout seul.',
        bgRestBoth: 'Ton ordinateur en ligne et tes apps marchent encore.',
        bgRestCloud: 'Ton ordinateur en ligne marche encore.',
        bgRestApps: 'Tes apps marchent encore.',
        bgLineGiftPct: 'Budget offert\u00a0: {pct}\u00a0% utilisés',
        bgLineGiftOver: 'Budget offert\u00a0: fini',
        bgLineAdded: 'Budget ajouté\u00a0: {left}',
        bgLineAiPct: 'Budget IA\u00a0: {pct}\u00a0% utilisés',
        bgAlert: 'Ton budget',
        oaRegion: 'Ce que Kaby veut envoyer',
        oaEmail: 'Kaby veut envoyer un e-mail',
        oaReply: 'Kaby veut répondre à un e-mail',
        oaCall: 'Kaby veut passer un appel',
        oaVoice: 'Kaby veut t’appeler pour enregistrer ta voix',
        oaSpokes: 'Kaby veut changer ce que dit ton numéro',
        oaGreeting: 'Accueil',
        oaDigits: 'Code composé',
        oaBrief: 'Ce qu’il sait',
        oaVoiceNote: 'Parle 15 à 30 secondes après le bip. Ta voix deviendra celle de ce numéro pour ses prochains appels.',
        oaFrom: 'De',
        oaTo: 'À',
        oaSubject: 'Objet',
        oaFiles: 'Pièces jointes',
        oaPurpose: 'But de l’appel',
        oaPrice: 'Prix',
        oaBlocked: 'Rien n’a été appelé : ce numéro est surtaxé, à tarif spécial ou court, et ne peut pas être appelé depuis ton numéro.',
        oaAllow: 'Autoriser',
        oaDeny: 'Refuser',
        oaSent: 'Envoyé.',
        oaDenied: 'Refusé : rien n’a été envoyé.',
        oaLate: 'Déjà répondu, ou expiré.',
        oaFailed: 'Rien n’a été envoyé ({code}).',
        // What the chosen cloud computer asks before an action that leaves it (a mission from this chat, « mixed » rule).
        caTitle: 'Ton ordinateur cloud demande ton accord',
        caShell: 'Lancer une commande',
        caWrite: 'Écrire un fichier',
        caEdit: 'Modifier un fichier',
        caConnector: 'Utiliser une app connectée',
        caOther: 'Une action qui sort de l’ordinateur',
        caWhat: 'Ce qu’il va faire :',
        caAllow: 'Autoriser',
        caAllowTurn: 'Autoriser pour toute la mission',
        caDeny: 'Refuser',
        caAllowed: 'Autorisé : l’ordinateur continue.',
        caDenied: 'Refusé : l’ordinateur ne le fera pas.',
        caLate: 'Déjà répondu, ou expiré.',
        caFailed: 'Réponse non envoyée ({code}).',
        caRegion: 'Accords demandés par ton ordinateur cloud',
        ctRegion: 'Tâches dans le cloud',
        ctSummary: 'Tâches dans le cloud · {n} en cours · {d} terminée(s)',
        ctDismiss: 'Effacer',
        ctWaiting: 'En attente',
        ctRunning: 'En cours',
        ctDone: 'Terminée',
        ctFailed: 'Échouée',
        ctStopped: 'Arrêtée',
        ctStopping: 'Arrêt en cours',
        ctLaunch: 'Lancer dans le cloud',
        ctLaunchTitle: 'Lancer {name} dans le cloud',
        ctLaunchWhere: 'Sur ton ordinateur cloud « {c} ». Ses rôles travaillent en parallèle ; tu suis la tâche dans la carte « Tâches dans le cloud », au-dessus de la zone de message.',
        ctLaunchNoComputer: 'Choisis d’abord ton ordinateur cloud dans le menu « Exécuter sur » d’une discussion.',
        ctLaunchMission: 'La mission',
        ctLaunchPlaceholder: 'Ce que l’équipe doit faire, et ce qu’elle doit rendre.',
        ctLaunchSend: 'Envoyer',
        ctLaunchCancel: 'Annuler',
        ctLaunchSending: 'Envoi…',
        ctLaunchSent: 'Envoyé. Suis-la dans la carte « Tâches dans le cloud ».',
        ctLaunchDefault: 'Ces rôles prennent ton modèle par défaut (le leur n’est que sur ton Mac) : {r}.',
        ctLaunchFailed: 'Pas envoyé : {why}',
        ctRoleWaiting: 'pas encore commencé',
        ctRoleWorking: 'au travail',
        ctRoleDone: 'terminé',
        ctRoleDefault: 'modèle par défaut (le sien n’est que sur ton Mac)',
        ctRoleUsed: 'Utilisé : {x}',
        ctTeamRoles: 'Rôles',
        ctStepRun: 'Lance une commande : {x}',
        ctStepWrite: 'Écrit {x}',
        ctStepRead: 'Lit {x}',
        ctStepSkill: 'Ouvre la compétence {x}',
        ctStepAgent: 'Confie une partie à un agent : {x}',
        ctStepImage: 'Crée une image',
        ctStepVideo: 'Crée une vidéo',
        ctStepAudio: 'Crée un son',
        ctStepSearch: 'Cherche sur le web',
        ctStepPage: 'Lit une page web',
        ctStepApp: 'Utilise une app connectée : {x}',
        ctStepPublish: 'Met une page en ligne : {x}',
        ctStepOther: 'Travaille ({x})',
        ctSince: 'depuis {m} min',
        ctTook: 'en {m} min',
        ctStop: 'Arrêter',
        ctStopFailed: 'Pas arrêtée ({code}).',
        ctAnswer: 'Réponse :',
        ctFiles: 'Fichiers revenus :',
        ctNoStep: 'Pas encore d’étape.',
        ctOpen: 'Voir le détail',
        ctClose: 'Replier',
        ctEndedTitle: 'Tâche cloud terminée',
        // Settings > Account: « My account » and « Referral » (what the web app says, in this bundle's voice).
        myaNav: 'Mon compte',
        myaLead: 'Ton compte Kybernos : formule, connexion, appareils et données. Ce qui engage le compte se change sur le web.',
        myaSignedOut: 'Connecte-toi depuis le menu du compte, en bas à gauche, pour voir ton compte.',
        myaOut: 'Tu n’es pas connecté',
        myaLoading: 'Chargement de ton compte…',
        myaFailed: 'Ton compte n’a pas pu être chargé',
        srvDownRead: 'Le serveur « {name} » ({host}) ne répond pas.',
        myaTryLater: 'Kybernos n’a pas répondu correctement. Réessaie dans un instant.',
        myaEdit: 'Modifier',
        myaSignedIn: 'Connecté',
        myaPlan: 'Formule',
        myaUsed: '{n} % utilisés.',
        myaLeft: 'Il reste {n} % de ton quota sur {window}.',
        myaUsedUp: 'Quota atteint.',
        myaNoAllowance: 'Aucun quota inclus.',
        myaOnCredit: 'Aucun budget inclus chaque mois : ton budget ajouté paie.',
        myaUsedOnCredit: 'Ta limite sur {window} est atteinte : ton budget ajouté paie.',
        myaPlanUnknown: 'Ta formule n’a pas pu être lue.',
        myaPlanWeb: 'Ta formule se gère sur le web.',
        myaManage: 'Gérer',
        myaPassword: 'Mot de passe',
        myaPwSet: 'Défini.',
        myaPwNone: 'Ce compte n’a pas de mot de passe.',
        myaPwSetAction: 'Définir un mot de passe',
        myaPwChange: 'Changer',
        myaMfa: 'Second facteur',
        myaMfaOn: 'Activé.',
        myaMfaOff: 'Désactivé. Un code d’une application sur ton téléphone, demandé à la connexion.',
        myaMfaNeedsPassword: 'Désactivé. Il faut d’abord un mot de passe.',
        myaTurnOn: 'Activer',
        myaDevices: 'Appareils',
        myaDevicesHint: 'Là où ton compte est connecté.',
        myaDevicesUnknown: 'La liste n’a pas pu être lue.',
        myaBrowser: 'Navigateur web',
        myaDevice: 'Appareil',
        myaThisDevice: 'Cet appareil',
        myaSignedOn: 'connecté le {date}',
        myaLastUsed: 'utilisé le {date}',
        myaUsedToday: 'utilisé aujourd’hui',
        myaUsedYesterday: 'utilisé hier',
        myaClientApp: 'Application Kybernos',
        myaMoreDevices: 'et {n} de plus',
        myaData: 'Tes données',
        myaDataHint: 'Gardées sur ton compte Kybernos.',
        ysTitle: 'Ta configuration',
        ysText: 'Gardée sur chacun de tes ordinateurs : équipes d’agents IA, compétences, leçons, espaces de travail, bases de données et automatisations.',
        ysOff: 'Ta configuration ne peut pas être lue pour le moment.',
        ysListOff: 'Tes ordinateurs cloud ne peuvent pas être listés pour le moment.',
        ysThis: 'Cet ordinateur',
        ysHere: 'Cet ordinateur',
        ysState_awake: 'Allumé',
        ysState_asleep: 'En veille',
        ysState_waking: 'Se réveille',
        ysState_winding_down: 'Se met en veille',
        ysState_off: 'Arrêté',
        ysNotSeen: 'Pas encore consulté',
        ysSeen: 'vu le {date}',
        ysNothing: 'Rien à copier pour le moment',
        ysNothingText: 'Tes équipes d’agents IA, compétences, leçons, bases de données et automatisations apparaîtront ici dès que tu en auras.',
        ysCopyTo: 'Copier vers…',
        ysCopyFrom: 'Copier depuis {from} vers un autre ordinateur',
        ysNone: 'Continuer quand cet ordinateur est éteint',
        ysNoneText: 'Un ordinateur cloud fait travailler tes agents et tes automatisations jour et nuit. Ta configuration peut y être copiée.',
        ysNew: 'Nouvel ordinateur',
        ysNewOne: 'Un autre ordinateur cloud',
        ysNewOneText: 'Commande-le sur le web, puis reviens ici pour y copier ta configuration.',
        ysFile: 'En fichier',
        ysFileText: 'À garder, ou à ouvrir sur un ordinateur qui a un autre compte.',
        ysDownload: 'Télécharger',
        ysImport: 'Importer',
        ysLastImport: 'Une configuration a été importée le {date}',
        ysLast: '{from} a été copié vers {to} le {date}',
        ysSee: 'Voir',
        ysBack: 'Retour',
        ysSteps: 'Étapes',
        ysS_what: 'Quoi',
        ysS_where: 'Où',
        ysS_copy: 'Copie',
        ysS_protect: 'Protéger',
        ysS_download: 'Télécharger',
        ysWhat: 'Que copier',
        ysWhatText: 'Rien n’est retiré de {from}.',
        ysFrom: 'Depuis',
        ysLookTitle: 'Voir ce qu’il y a sur {from}',
        ysLookText: 'Cela prend quelques secondes.',
        ysLookAsleep: 'Il va se réveiller pour cela, ce qui peut prendre une minute.',
        ysLook: 'Regarder',
        ysLooking: 'Lecture de {from}…',
        ysAlready: 'Déjà dans ton compte :',
        ysAlreadyText: 'ta formule, ses modèles et tes souvenirs. Ils te suivent sur chaque ordinateur.',
        ysStays: 'Reste sur {from}',
        ysOfGroups: '{n} sur {total} sélectionnés',
        ysContinue: 'Continuer',
        ysWait: 'Un instant…',
        ysWhere: 'Où la mettre',
        ysWhereText: 'Choisis un ordinateur. Tu pourras copier vers un autre ensuite.',
        ysPickOne: 'Choisis un ordinateur',
        ysFree: '{size} libres',
        ysSafe: 'Rien n’est écrasé',
        ysSafeText: 'Ce qui est déjà sur {to} y reste. Si un nom est pris, les deux sont gardés. Une copie de sécurité est faite d’abord.',
        ysWakes: 'Il va se réveiller pour la copie.',
        ysTight: 'Pas assez de place sur {to}',
        ysTightText: 'Il faut {need} pour la copie et sa copie de sécurité, {free} sont libres.',
        ysLess: 'Choisir moins',
        ysFromTo: '{from} vers {to}',
        ysKeepOn: 'Laisse cet ordinateur allumé pendant la copie.',
        ysCopy: 'Copier',
        ysCopying: 'Copie de {from} vers {to}',
        ysImporting: 'Import de ta configuration',
        ysUndoing: 'Annulation de la copie sur {to}',
        ysKeepWorking: 'Tu peux continuer à travailler, ou quitter cette page.',
        ysP_pack: 'Préparer ce qui est sur {from}',
        ysP_send: 'L’envoyer, chiffré',
        ysP_apply: 'Le mettre en place sur {to}',
        ysP_check: 'Vérifier que tout est arrivé',
        ysStepDone: 'Fait',
        ysStop: 'Arrêter la copie',
        ysHide: 'Retour à Mon compte',
        ysStopped: 'La copie a été arrêtée',
        ysFailTitle: 'Cela n’a pas marché',
        ysUnchanged: '{to} est comme avant.',
        ysCopied: '{from} est copié vers {to}',
        ysImported: 'Ta configuration est là',
        ysAllThere: 'Tout y était déjà : rien n’a dû être copié.',
        ysSame: '{n} y étaient déjà.',
        ysDone: 'Terminé',
        ysUndo: 'Annuler cette copie',
        ysUndoAsk: 'Annuler cette copie ?',
        ysUndoAskText: 'Ce qui a été ajouté sur {to} est retiré. Ce que tu y as modifié depuis reste.',
        ysUndoFirst: 'Ses automatisations tournent de nouveau sur cet ordinateur.',
        ysUndoYes: 'Annuler la copie',
        ysUndoNo: 'La garder',
        ysUndone: 'La copie est annulée',
        ysUndoneText: '{to} est comme avant.',
        ysUndoneKept: 'Ces éléments ont été modifiés depuis la copie : ils sont gardés.',
        ysNoSafety: 'Pas de copie de sécurité',
        ysNoSafetyText: 'La place manquait pour la faire. « Annuler cette copie » marche quand même.',
        ysBoth: 'Gardés en double',
        ysBothText: 'Le nom était pris : ce qui est arrivé en a un nouveau.',
        ysAutos: 'Où tournent tes automatisations',
        ysAutosText: 'Chacune tourne à un seul endroit, pour que rien ne soit fait deux fois.',
        ysAutoHere: 'Tourne sur {from}. En pause sur {to}.',
        ysAutoThere: 'Tourne sur {to}. En pause sur {from}.',
        ysAutoAsk: 'Te demande avant d’agir : {to} ne sait pas encore demander, elle reste donc sur {from}.',
        ysThisLow: 'cet ordinateur',
        ysAutoApprove: 'Pas encore approuvée : approuve-la d’abord dans Automatisations.',
        ysAutoFail: 'Elle n’a pas pu être déplacée. Elle tourne toujours au même endroit.',
        ysRunOn: 'Lancer sur {to}',
        ysRunAll: 'Lancer les {n} sur {to}',
        ysBring: 'Ramener',
        ysPaused: 'Les automatisations sont en pause',
        ysPausedText: 'Elles tournent toujours sur {from}. Active celles que tu veux sur {to} dans Automatisations, et désactive-les là d’où elles viennent.',
        ysPausedImport: 'Vérifie-les dans Automatisations, puis active celles que tu veux.',
        ysPausedShort: 'Les automatisations arrivent en pause.',
        ysConnect: 'À reconnecter',
        ysConnectText: 'Les mots de passe et les clés ne sont jamais copiés.',
        ysConnectKeys: 'Sur {to}, reconnecte tes fournisseurs d’IA et tes applications si tes agents s’en servent.',
        ysLeftOut: 'Laissé de côté',
        ysInstructions: 'Tes instructions',
        ysNChats: 'Conversations',
        ysNChatsText: 'Elles restent là où tu les as eues.',
        ysNFiles: 'Fichiers de tes espaces de travail',
        ysNFilesText: 'Les espaces de travail sont copiés, pas les fichiers de leurs dossiers.',
        ysNVault: 'Coffre',
        ysNVaultText: 'Il reste sur l’ordinateur où tu l’as rempli.',
        ysNKeys: 'Connexions et clés',
        ysNKeysText: 'Jamais copiées : tu te reconnectes sur l’autre ordinateur.',
        ysNLocal: 'Modèles locaux',
        ysNLocalText: 'Ils ont besoin du matériel de cet ordinateur.',
        ysG_teams: 'Équipes d’agents IA',
        ysG_skills: 'Compétences',
        ysG_lessons: 'Leçons et instructions',
        ysG_workspaces: 'Espaces de travail',
        ysG_dbs: 'Bases de données',
        ysG_automations: 'Automatisations',
        ysG_settings: 'Choix de routage des IA',
        ysD_teams: 'Leurs agents, rôles et fichiers.',
        ysD_skills: 'Ce que tes agents savent faire.',
        ysD_lessons: 'Ce que Kaby a appris avec toi.',
        ysD_workspaces: 'Noms, instructions et réglages. Les fichiers restent.',
        ysD_dbs: 'Les tables et leur contenu.',
        ysD_automations: 'Elles arrivent en pause, pour que rien ne tourne deux fois.',
        ysD_settings: 'Ce que l’Auto Mode peut choisir.',
        ysN_teams: '{n} équipes d’agents IA',
        ysN_teams1: '1 équipe d’agents IA',
        ysN_skills: '{n} compétences',
        ysN_skills1: '1 compétence',
        ysN_lessons: '{n} leçons',
        ysN_lessons1: '1 leçon',
        ysN_workspaces: '{n} espaces de travail',
        ysN_workspaces1: '1 espace de travail',
        ysN_dbs: '{n} bases de données',
        ysN_dbs1: '1 base de données',
        ysN_automations: '{n} automatisations',
        ysN_automations1: '1 automatisation',
        ysUnitKB: 'Ko',
        ysUnitMB: 'Mo',
        ysUnitGB: 'Go',
        ysW_secret: 'Semble contenir un mot de passe ou une clé : non pris.',
        ysW_shipped: 'Fournie avec Kybernos : l’autre ordinateur a la sienne.',
        ysW_name: 'Son nom ne peut pas servir sur un autre ordinateur.',
        ysW_too_large: 'Trop gros pour la copie.',
        ysW_unreadable: 'N’a pas pu être lu.',
        ysW_hosted: 'Déjà hébergée dans le cloud : connecte-toi à elle depuis l’autre ordinateur.',
        ysW_webhook: 'Lancée par une adresse web qui appartient à cet ordinateur.',
        ysW_elsewhere: 'Tourne déjà sur un autre ordinateur.',
        ysW_no_room: 'Il n’y a plus de place pour elle là-bas.',
        ysW_no_team: 'Son équipe n’a pas été copiée.',
        ysW_kept_here: 'L’autre ordinateur a déjà le sien, qui a été gardé.',
        ysW_second_business: 'L’autre ordinateur a déjà sa base d’entreprise, qui a été gardée.',
        ysW_invalid: 'Est abîmé : non pris.',
        ysProtect: 'Protège ton fichier',
        ysProtectText: 'Le fichier contient tes bases de données et tes leçons. Avec une phrase secrète, toi seul peux l’ouvrir.',
        ysPass: 'Phrase secrète',
        ysPassAgain: 'La même, encore une fois',
        ysPassHint: '12 caractères au moins. Kybernos ne peut pas la retrouver pour toi.',
        ysPassShort: '12 caractères au moins.',
        ysPassDiffer: 'Les deux ne sont pas identiques.',
        ysNoKey: 'Aucun mot de passe ni clé à l’intérieur.',
        ysNoPass: 'Sans phrase secrète',
        ysBare: 'Télécharger sans protection ?',
        ysBareTitle: 'Toute personne qui a le fichier peut le lire',
        ysBareText: 'Cela comprend tes bases de données et tes leçons.',
        ysBareNo: 'Ajouter une phrase secrète',
        ysBareYes: 'Télécharger quand même',
        ysSaved: 'Ta configuration est enregistrée',
        ysUse: 'Pour t’en servir',
        ysUseText: 'Sur l’autre ordinateur : Réglages, Mon compte, Ta configuration, Importer.',
        ysNotIn: 'Pas dans le fichier',
        ysNotInText: 'Tes conversations, les fichiers de tes espaces de travail, tes mots de passe et tes clés.',
        ysImportTitle: 'Importer une configuration',
        ysImportText: 'Tu vois ce qu’il contient avant que quoi que ce soit change.',
        ysDrop: 'Dépose un fichier .kybernos ici',
        ysChoose: 'Choisir un fichier',
        ysReading: 'Lecture…',
        ysUnlock: 'Ouvrir le fichier',
        ysOpen: 'Ouvrir',
        ysInside: 'Ce qu’il contient',
        ysMadeMine: 'Créé le {date} sur {from}.',
        ysMadeOther: 'Créé le {date} sur {from}, avec un autre compte.',
        ysOther: 'Ce fichier ne vient pas de ton compte',
        ysOtherText: 'Les compétences et les automatisations disent à tes agents quoi faire. Lis-les, puis coche seulement ce en quoi tu as confiance.',
        ysRead: 'Lire',
        ysClose: 'Fermer',
        ysE_failed: 'Un problème est survenu. Réessaie dans un instant.',
        ysE_offline: 'Kybernos ne répond pas sur cet ordinateur. Réessaie dans un instant.',
        ysE_busy: 'Une copie est déjà en cours. Attends qu’elle se termine.',
        ysE_not_connected: 'Connecte-toi d’abord à ton compte Kybernos.',
        ysE_no_computer: 'Cet ordinateur cloud n’est plus sur ton compte.',
        ysE_update_needed: 'A besoin de sa prochaine mise à jour pour copier une configuration.',
        ysE_no_room: 'Il n’y a pas assez de place sur l’ordinateur.',
        ysE_stopped: 'Rien n’a été changé sur l’autre ordinateur.',
        ysE_not_answering: 'L’ordinateur cloud n’a pas répondu à temps. Regarde-le avant de réessayer : une partie du travail a pu être faite.',
        ysE_unreachable: 'Kybernos est injoignable. Vérifie ta connexion.',
        ysE_interrupted: 'L’application a été fermée pendant la copie. Ce qui avait commencé sur cet ordinateur a été annulé.',
        ysE_nothing_to_undo: 'Il n’y a plus rien à annuler.',
        ysE_not_stoppable: 'Trop tard pour arrêter : la mise en place est en cours. Tu pourras l’annuler ensuite.',
        ysE_passphrase_needed: 'Ce fichier a besoin de sa phrase secrète.',
        ysE_passphrase_short: 'La phrase secrète doit avoir 12 caractères au moins.',
        ysE_passphrase_wrong: 'Ce n’est pas la phrase secrète de ce fichier.',
        ysE_damaged: 'Le fichier est abîmé. Rien n’a été changé.',
        ysE_not_a_setup: 'Ce n’est pas un fichier de configuration Kybernos.',
        ysE_newer_version: 'Ce fichier vient d’un Kybernos plus récent. Mets d’abord celui-ci à jour.',
        ysE_too_large: 'C’est trop gros : 500 Mo au plus. Choisis moins.',
        ysE_upload_cut: 'Le fichier n’est pas arrivé en entier. Réessaie.',
        ysE_update_server: 'Les serveurs Kybernos ne le proposent pas encore.',
        ysE_feature_not_in_plan: 'Ta formule ne comprend pas cela.',
        ysE_insufficient_quota: 'Ta formule est épuisée pour le moment. Cela remarchera quand elle se renouvellera.',
        myaExport: 'Exporter mes données',
        myaExportText: 'Un fichier avec tout ce que contient ton compte.',
        myaExportAction: 'Exporter',
        myaDelete: 'Supprimer mon compte',
        myaDeleteText: 'Supprime ton compte et tes données. C’est irréversible.',
        myaDeleteAction: 'Supprimer',
        myaWebNote: 'Les boutons marqués ↗ ouvrent ton navigateur, déjà connecté : ce qui engage ton compte se change là-bas.',
        myaSupport: 'Aide et mentions légales',
        myaTerms: 'Conditions d’utilisation',
        myaPrivacy: 'Confidentialité',
        myaWebHint: 'S’ouvre dans ton navigateur',
        rfpNav: 'Parrainage',
        rfpLead: 'Ton code et ton lien de parrainage, ce qu’ils t’ont rapporté, et la case pour utiliser un code.',
        rfpSignedOut: 'Connecte-toi depuis le menu du compte, en bas à gauche, pour voir ton code.',
        rfpLoading: 'Chargement de ton code de parrainage…',
        rfpFailed: 'Ton code de parrainage n’a pas pu être chargé',
        rfpRunning: 'Offre en cours',
        rfpOkTitle: 'Le code a été accepté',
        rfpOffTitle: 'Aucune offre de parrainage n’est utilisable pour le moment',
        rfpOffer: '{amount} de budget peut revenir à toi comme à la personne que tu invites',
        rfpForever: 'Le budget n’expire pas.',
        rfpValid1: 'Le budget dure 1 jour.',
        rfpValid: 'Le budget dure {days} jours.',
        rfpEnds: 'L’offre court jusqu’au {date}.',
        rfpLimits: 'Des limites s’appliquent.',
        rfpCapped: 'Utiliser ton code ne rapporte rien en ce moment.',
        rfpCapZero: 'Ton code a atteint le nombre de personnes qu’il peut amener.',
        rfpCap1: 'Jusqu’à 1 personne de plus',
        rfpCap: 'Jusqu’à {n} personnes de plus',
        rfpNone: 'Quand une offre sera utilisable, ton code s’affichera ici.',
        rfpCode: 'Ton code',
        rfpLink: 'Ton lien',
        rfpCopy: 'Copier',
        rfpCopyLink: 'Copier le lien',
        rfpHeroOn: 'Invite tes amis, gagnez chacun {amount}',
        rfpHeroOff: 'Invite tes amis sur Kybernos',
        rfpYouGet: 'Toi',
        rfpYouGetText: '{amount} de budget pour chaque ami qui utilise ton lien.',
        rfpTheyGet: 'Ton ami',
        rfpTheyGetText: '{amount} de budget à son inscription avec ton lien.',
        rfpCopyInvite: 'Copier le lien d’invitation',
        rfpShareWeb: 'Partager sur le web',
        rfpShareMobile: 'Partager sur mobile',
        rfpShareOn: 'Partager sur {where}',
        rfpScan: 'Scanne ce code avec un téléphone : il ouvre ton lien d’invitation.',
        rfpMailTitle: 'Inviter par e-mail',
        rfpMailLabel: 'Adresse e-mail de ton ami',
        rfpMailDo: 'Préparer l’e-mail',
        rfpMailNote: 'Ton application de messagerie s’ouvre avec le message prêt : c’est toi qui l’envoies.',
        rfpMailBad: 'Cette adresse ne ressemble pas à une adresse e-mail.',
        rfpMailSubject: 'Une invitation pour Kybernos',
        rfpHistory: 'Tes invitations',
        rfpShare: 'Partager',
        rfpShareText: 'Essaie Kybernos avec mon lien d’invitation :',
        rfpCopiedCode: 'Code copié.',
        rfpCopiedLink: 'Lien copié.',
        rfpCopyFailed: 'La copie n’a pas fonctionné ici. Le texte est sélectionné : copie-le avec le clavier.',
        rfpBrought: 'Ce que ton code a rapporté',
        rfpNobody: 'Personne n’a encore utilisé ton code.',
        rfpUsed1: '1 personne l’a utilisé · {amount} de budget gagnés.',
        rfpUsed: '{n} personnes l’ont utilisé · {amount} de budget gagnés.',
        rfpGone: 'Compte supprimé',
        rfpUsedOn: 'A utilisé ton code le {date}',
        rfpMore: 'et {n} de plus',
        rfpReferred: 'Ton compte a déjà utilisé un code de parrainage.',
        rfpHaveTitle: 'Tu as un code ?',
        rfpHaveText: 'Un compte peut utiliser un seul code, une seule fois, peu après sa création.',
        rfpHaveLabel: 'Code de parrainage',
        rfpHaveDo: 'Utiliser ce code',
        rfpHaveEmpty: 'Saisis d’abord le code.',
        rfpUsing: 'Utilisation du code…',
        rfpOk: '{amount} de budget ont été ajoutés à ton compte, et le même montant à la personne à qui appartient le code.',
        rfpOkUntil: 'Le budget est utilisable jusqu’au {date}.',
        rfpErrInvalid: 'Ce code ne peut pas être utilisé. Vérifie que tu l’as bien saisi ; si c’est le cas, ce n’est pas un code que tu peux utiliser.',
        rfpErrEmail: 'Cette adresse e-mail n’est pas acceptée pour les récompenses de parrainage. Pour en recevoir une, utilise une adresse que tu gardes (pas une adresse jetable).',
        rfpErrVerify: 'Confirme d’abord ton adresse e-mail, puis utilise le code.',
        rfpErrNotNew: 'Un code ne s’utilise que peu après la création d’un compte, et ce compte a dépassé ce délai. Rien n’a été ajouté.',
        rfpErrAlready: 'Un code a déjà été utilisé pour ce compte ou cette adresse e-mail, et il ne peut l’être qu’une fois.',
        rfpErrNoOffer: 'Au moment de ton essai, aucune offre de parrainage n’était en cours : rien n’a été ajouté ni consommé.',
        rfpErrExhausted: 'Au moment de ton essai, l’offre n’avait plus de place : rien n’a été ajouté ni consommé.',
        rfpErrDaily: 'La limite quotidienne de récompenses de parrainage est atteinte : rien n’a été ajouté. Réessaie plus tard.',
        rfpErrCap: 'Ce code a déjà amené autant de personnes qu’il le peut : rien n’a été ajouté.',
        rfpErrNetwork: 'Ce code ne peut pas être utilisé depuis cette connexion : rien n’a été ajouté.',
        rfpErrRate: 'Trop d’essais avec des codes de parrainage. Attends un moment (jusqu’à une heure) avant de réessayer.',
        rfpErrBusy: 'Des récompenses sont en cours de versement : rien n’a été ajouté. Réessaie dans un instant.',
        rfpErrUnknown: 'Le serveur n’a pas répondu correctement : impossible de dire si le code a été utilisé. Réessaie ; s’il l’a été, ce sera dit.',
        rfpErrBrowser: 'Le serveur demande de le faire depuis le web : ouvre la page Parrainage.',
        rfpOpenWeb: 'Ouvrir sur le web',
        rfpOnWebTitle: 'Ton lien de parrainage est sur ton compte',
        rfpOnWeb: 'Un ordinateur cloud n’y a pas accès. Ouvre la page Parrainage sur le web pour copier ton lien.',
        kyGuidNote: 'La consigne de ton métier, ajoutée aux nouvelles conversations. Tu peux la modifier ou la retirer : c’est une consigne, pas une garantie.',
        kyGuidReset: 'Texte du métier',
        kyGuidRemove: 'Retirer',
        kyGuidRemoved: 'Retirée : Kaby n’ajoute rien.',
        kyInstrTitle: 'Instructions personnalisées',
        kyInstrPh: 'Sois direct. Phrases courtes…',
        kyInstrNote: 'Gardées sur cet ordinateur : tous les agents les lisent, dans les nouvelles conversations.',
        kyFieldTitle: 'Ton métier',
        kyFieldSub: 'Comment Kaby travaille pour toi : ton métier, ce qui est confidentiel, ce qu’il ne doit jamais faire.',
        kyInstrSub: 'Comment tu veux qu’on te réponde.',
        kyShared: 'Partagées avec tous les agents',
        kySugAddMine: 'Ajouter à mes instructions personnalisées',
        kySugNotNow: 'Pas maintenant',
        kyMovedBanner: 'Ton métier et tes instructions personnalisées ont déménagé ici (ils étaient dans les réglages).',
        kyMovedBannerNote: 'Ce sont les mêmes réglages, maintenant sur la page de l’agent que chaque nouvelle conversation ouvre.',
        kyInstrNone: 'Le fichier des instructions n\'a pas pu être lu sur cet ordinateur.',
        kySugTitle: 'Kaby suggère d’ajouter ceci',
        kySugHeading: 'Appris de ton travail',
        kySugEdit: 'Modifier',
        kySugNote: 'Issu de « Apprendre mon métier ». Cela devient du texte simple dans le champ ci-dessus : modifie-le ou supprime-le quand tu veux.',
        kyInstrErr: 'Pas enregistrées : {why}.',
        kyWhyReserved: 'le texte contient un repère réservé de Kybernos',
        kyWhyDamaged: 'la section Kybernos de AGENTS.md est abîmée : corrige-la ou supprime-la à la main',
        kyWhyLong: 'le texte dépasse {max} caractères',
        kyWhyUnreadable: 'le fichier n\'a pas pu être lu',
        kyWhyWrite: 'le fichier n\'a pas pu être écrit',
        kySave: 'Enregistrer',
        kySaving: 'Enregistrement…',
        kySaved: 'Enregistré ✓',
        kyModelsTitle: 'Modèles',
        kyModelsCount: '{n} modèles · formule {plan}',
        kyModelsNone: 'Aucun modèle importé',
        kyLastOn: 'dernier import le {date}',
        kyModelsWarn: 'Import partiel : la route du fournisseur n\'a pas pu être écrite dans les réglages — « Réimporter » réessaie.',
        kyModelsFail: 'Réimport impossible — réessaie.',
        kyImport: 'Importer les modèles',
        kyReimport: 'Réimporter',
        kyImporting: 'Import…',
        kyChatsTitle: 'Chats Kybernos',
        kyChatsNote: 'Envoie le titre et la date de tes conversations Kybernos (jamais leur contenu) à ton compte Kybernos, pour que tu les retrouves dans l’application web. Rien n’est envoyé sans ta confirmation.',
        kyChatsSend: 'Envoyer les chats Kybernos',
        kyChatsAsk: 'Envoyer la liste maintenant ?',
        kyChatsYes: 'Oui, envoyer',
        kyChatsNo: 'Annuler',
        kyModelsAuto: 'La liste se met à jour toute seule quand ta formule ou ton serveur change.',
        kyChatsSending: 'Envoi…',
        kyChatsLast: 'Dernier envoi',
        kyChatsFail: 'Envoi impossible — réessaie.',
      },
      en: {
        menu: 'Kybernos Cloud',
        connectorAskWaiting: 'Waiting for approval',
        connectorAskReject: 'Reject',
        connectorAskAllow: 'Allow once',
        connectorAskAllowTurn: 'Allow for this turn',
        subtitle: 'Connect this app to your Kybernos account.',
        connect: 'Connect Kybernos Cloud',
        pairingTitle: 'Pairing in progress',
        pairingBody: 'Open the activation page: the code is copied, paste it there to confirm. Kybernos will connect on its own.',
        openPage: 'Open activation page',
        copyCode: 'Copy code',
        copied: 'Code copied',
        cancel: 'Cancel request',
        waiting: 'Waiting for your confirmation in the browser…',
        connected: 'Connected',
        email: 'Email',
        plan: 'Plan',
        // DSH already says « Teams » (AI Teams): the same word here, not two
        // vocabularies for the same thing.
        workspaces: 'Teams',
        kybers: 'AI agent teams',
        spaceTitle: 'Team',
        wsSwitchTitle: 'Switch team',
        wsPageTitle: 'Team',
        wsPersonal: 'Personal',
        wsNewTitle: 'Create a team',
        wsNewName: 'Team name',
        wsNewCreate: 'Create',
        wsNewHosted: 'Create in Kybernos',
        wsNewErr: 'The server refused to create the team.',
        wsNewIntro: 'A team is a shared place for your agents, chats and members. It starts without a plan: you choose one after creating it.',
        wsNewNoPlan: '“{name}” is created, without a plan yet. You are still in “{here}”.',
        // Joining with an invitation link (the row under « Create a team »).
        joinRow: 'Join with an invitation link',
        joinIntro: 'Paste the link from the invitation e-mail, or just the code in it.',
        joinField: 'Invitation link or code',
        joinCheck: 'Check',
        joinChecking: 'Checking…',
        joinCancel: 'Cancel',
        joinAccept: 'Join the team',
        joinAccepting: 'Joining the team…',
        joinWho: '{inviter} invited you to join “{team}” as {role}.',
        joinWhoAnon: 'You were invited to join “{team}” as {role}.',
        joinSentTo: 'Sent to {email}.',
        joinMismatch: 'It was sent to {invited} and you are signed in as {email}: the server accepts it only for the account that owns that address.',
        joinOtherHost: 'This link comes from {link}; your active server is {active}.',
        joinEmpty: 'Paste the invitation link or code.',
        joinJunk: 'That is neither an invitation link nor its code.',
        joinNotInvitation: 'That link is not an invitation: it should end with /invitations/accept?token=…',
        joinNoToken: 'This invitation link is cut off: the code is missing. Copy the whole link from the e-mail.',
        joinGone: 'This invitation cannot be used. It may have expired, been used or withdrawn, or it is meant for another account than yours. Ask the person who invited you for a new one, or sign in with the address it was sent to.',
        joinSeats: 'The team has no free seat at the moment. The link stays valid: ask its owner to make room, then try again.',
        joinBusy: 'Too many tries for now. Wait a moment, then try again.',
        joinDown: 'The server could not be reached. Check your connection, then try again.',
        joinSignedOut: 'You are signed out: sign in again, then try again.',
        joinFailed: 'That did not work out. You can finish it in your browser.',
        joinBrowser: 'Open in the browser',
        joinNoPlan: 'You joined “{name}”, which has no plan yet. You are still in “{here}”.',
        planNone: 'No plan',
        trialDays: 'Free trial: {n} days left',
        trialOneDay: 'Free trial: 1 day left',
        trialLastDay: 'Free trial: last day',
        trialOn: 'Free trial',
        suTrialEnds: 'It ends on {date}. Nothing is charged without your yes.',
        extra: 'Extra budget',
        extraNone: 'None — ask an owner or an admin',
        extraShare: '{pct} used of {cap} · {left} left',
        extraShareHint: 'What the team’s top-ups may pay for you over 30 days, beyond your plan share. Used: Models {models} · Cloud {cloud} · Connectors {connectors}',
        pctSaid: '{pct}%',
        runOnTitle: 'Where the work runs',
        runOnHere: 'This machine',
        runOnHereSub: 'The work runs on the local machine.',
        runOnAwake: 'Cloud Computer · awake — the task runs there.',
        runOnAsleep: 'Cloud Computer · asleep — it wakes up for the task.',
        runOnWinding: 'Cloud Computer · going to sleep.',
        runOnWaking: 'Cloud Computer · being set up, not ready yet.',
        runOnOff: 'Cloud Computer · not available right now.',
        runOnPaidOnly: 'Available with a subscription',
        runOnBeta: 'Beta',
        runOnWhere: 'Where does Kaby work?',
        runOnModeLocal: 'This Mac',
        runOnModeLocalSub: 'Kaby works on this Mac',
        runOnModeHybrid: 'Hybrid',
        runOnModeHybridSub: 'The Mac drives, the cloud runs the heavy tasks',
        runOnModeCloud: 'Standalone cloud',
        runOnModeCloudSub: 'The cloud takes charge of the whole mission',
        runOnPlain: 'In plain words:',
        runOnExample: 'Example:',
        runOnLocalPlain: 'Keep the Mac awake. The AI model you chose may be online.',
        runOnLocalExample: '“Summarise these 12 PDFs” → Kaby builds the table here, with no remote computer.',
        runOnHybridPlain: 'Kaby coordinates on this Mac and hands the heavy tasks to the cloud. Keep the Mac awake.',
        runOnHybridExample: '“Summarise these 12 PDFs” → Kaby sorts here, {d} summarises the selected PDFs, then Kaby assembles the table here.',
        runOnCloudPlain: '{d} takes over. Only close the Mac once it has confirmed the handoff.',
        runOnCloudExample: '“Summarise these 12 PDFs” → {d} builds the table, even if the Mac is closed.',
        runOnMachine: 'Cloud computer',
        runOnNoMachine: 'No computer available',
        runOnDetails: 'Technical details · schema',
        runOnMacYes: 'Mac required: yes',
        runOnMacNo: 'Mac required: no, once accepted',
        runOnAutoTitle: 'Autopilot',
        runOnGoal: 'Prepare a goal',
        runOnGoalHint: 'Write your goal after /goal, then send the message. Follow and change it from the goal banner.',
        runOnGoalBlocked: 'The field already holds a command or a send in progress. Finish it first: your draft was not changed.',
        runOnErrSession: 'This chat is not ready yet. Try again in a moment.',
        runOnErrChoice: 'This choice could not be applied. Check the chosen computer.',
        runOnErrGeneric: 'Could not save. Try again.',
        planChoose: 'Choose a plan',
        profCompte: 'Account',
        profParrain: 'Referral',
        profAssets: 'Assets',
        profApparence: 'Light or dark',
        menuDisplay: 'Theme',
        menuDisplaySimple: 'Simple',
        menuDisplayComplete: 'Complete',
        menuThemeRefused: 'The theme did not change. Try again.',
        menuLanguage: 'Language',
        profLogout: 'Sign out',
        spaceMark: 'active',
        spaceUnknown: 'Unknown team — nothing was changed.',
        models: 'Models',
        // DSH chats → webapp (session directory, metadata only)
        // Account memory (cloud feature #2)
        reconnect: 'Reconnect',
        disconnect: 'Sign out',
        revokedTitle: 'Reconnection required',
        revokedBody: 'This session was revoked from Kybernos.',
        errorTitle: 'Could not connect',
        errNet: 'The app cannot reach the Kybernos server. Check the connection, then try again.',
        errBusy: 'Too many attempts in a short time. Wait a minute, then try again.',
        errStart: 'The Kybernos server did not accept the connection request. Try again in a moment.',
        errProfile: 'Your account could not be read just now. Try again in a moment.',
        errUnreadable: 'The server answered something Kybernos cannot read. Try again; if it keeps happening, check the address of the server.',
        pairingExpires: 'Code valid until',
        pairingDenied: 'The connection was refused in the browser. Start again if it was a mistake.',
        pairingExpired: 'The code expired before it was confirmed. Start again.',
        retry: 'Retry',
        close: 'Close',
        none: '—',
        loading: 'Loading…',
        footHint: 'Sign in to sync your sessions and devices.',
        footConnect: 'Sign in',
        footPairing: 'Pairing in progress: confirm the code in your browser.',
        footPairingAction: 'Show code',
        footPairDenied: 'Connection refused',
        footPairExpired: 'Code expired',
        footSignInAgain: 'Sign in again',
        footEnded: 'Your session ended',
        sessionEnded: 'Your session ended: the server no longer recognises this device. Sign in again to carry on.',
        footUnreadable: 'Session could not be read',
        sessionUnreadable: 'This app\’s connection file could not be read (it is damaged or unreadable), so it takes you for signed out. Sign in again to carry on.',
        notifTitle: 'Notifications',
        notifEmpty: 'Nothing new so far.',
        notifClear: 'Clear all',
        notifDismiss: 'Dismiss',
        menuPlanCta: 'See plans',
        menuUsageLimits: 'Usage limits',
        menuWebsite: 'Website',
        menuHelp: 'Help',
        menuUpdate: 'Update available',
        menuUpdateGo: 'Update',
        menuFeedback: 'Send feedback',
        menuSettingsApp: 'Settings',
        menuTeamsSettings: 'Team settings',
        quotaPayment: 'The last payment for {name} failed: AI calls are paused until it is settled.',
        quotaPaymentAdmin: ' Fix it in Billing.',
        quotaYourPlan: 'your plan',
        quotaPaymentMember: ' Ask an owner or admin of {name}.',
        quotaUsedUp: '{pct}% of your {window} allowance{cap} is used — it comes back {when}.',
        quotaNoAllowance: 'Your budget is used up — this plan includes none each month.',
        quotaNoAllowanceCap: 'A cap set in {name} gives you no allowance.',
        quotaUsedUpTeam: '{pct}% of the {window} allowance of {name} is used — it comes back {when}.',
        quotaNear: '{pct}% of your {window} allowance{cap} is used.',
        quotaNearTeam: '{pct}% of the {window} allowance of {name} is used.',
        quotaCap: ' (a cap set in {name})',
        quotaBackMin: 'in about {n}\u00a0min',
        quotaBackHours: 'in about {n}\u00a0h',
        quotaBackDays: 'in about {n}\u00a0days',
        quotaBackUnknown: 'as older use leaves that window, and is whole again {window} after your last call',
        quotaMoreSolo: ' Take a bigger plan or add budget to go on now.',
        quotaMoreSoloWait: ' Upgrade to go on now, or wait.',
        rowNoAdapter: 'This model comes from your Kybernos account, and this app is not signed in to it any more. Sign in again to use it.',
        rowPhoneNoProcess: 'This task needs an external program that cannot run on this phone. Connect or choose a remote or cloud Kybernos computer to run it.',
        rowPhoneConnectComputer: 'Connect a computer',
        rowTeamGone: 'You are no longer in the team this chat was billed to, so the message was not sent. Kybernos is updating your teams: send it again in a moment.',
        rowTeamGoneNow: 'You are no longer in the team this chat was billed to, so the message was not sent. Kybernos is now in {name}: send it again.',
        rowRouteStale: 'Your messages would be billed to {name}. Try again.',
        rowProviderNotAccepted: 'This model’s provider must first be accepted for your account or team. It is not an invalid key, and nothing was charged. An owner or an admin accepts it once in AI Providers and Models, or pick another model.',
        rowProviderNotAcceptedOpen: 'Open the providers',
        rowConnectionCut: 'The connection to the model was cut before its answer ended. What was already done is kept. Check your internet connection (or that your local model is running), then send “Continue”.',
        rowTooDearForBudget: 'With this model, this request costs more than what is left of your budget: nothing was spent. Send it again with a cheaper model (in Auto mode one is picked for you) or in a shorter conversation.',
        rowNoBudgetConfigured: 'No budget is configured for your account in this team: nothing was spent. Ask an admin to set one.',
        rowTeamLeft: 'You are no longer in this team, so the message was not sent. This window stays with that team: open Personal to carry on.',
        rowTeamLeftOpen: 'Open Personal',
        teamLeftName: 'Team you left',
        rowRetryDown: 'The Kybernos server “{name}” ({host}) is not answering: the app keeps retrying',
        quotaNoPlan: '{name} has no plan yet, so nobody in it can use the models.',
        quotaNoPlanAdmin: ' Choose a plan to turn them on.',
        quotaNoPlanMember: ' Ask an owner or admin of {name} to choose one.',
        quotaMoreAdmin: ' Add budget or raise the cap on the website.',
        quotaMoreMember: ' Ask an owner or admin of {name} for more budget.',
        quotaMoreAdminWait: ' Upgrade the plan or raise the cap on the website, or wait.',
        quotaMoreMemberWait: ' Ask an owner or admin of {name} to upgrade the plan or raise the cap, or wait.',
        quotaOpenConsole: 'Open the plan page',
        quotaClose: 'Close',
        quotaWorkspace: 'this team',
        quotaHours: '{n} hours',
        quotaDays: '{n} days',
        quotaMinutes: '{n} minutes',
        quotaHours1: '1 hour',
        quotaDays1: '1 day',
        quotaMinutes1: '1 minute',
        quotaBackDays1: 'in about 1\u00a0day',
        roleOwner: 'Owner',
        roleAdmin: 'Admin',
        roleMember: 'Member',
        spaceMembers: '{n} members',
        spaceMembers1: '1 member',
        spaceKindPersonal: 'Personal',
        spaceKindTeam: 'Team',
        spacePrivate: 'private',
        spaceShared: 'shared',
        spaceSwitching: 'Switching…',
        accountRowUsed: '{pct}% used',
        teamDshStarting: 'Starting…',
        teamDshFailed: 'Could not open {name} right now. Try again in a moment.',
        teamDshPhone: 'Teams are not available on the phone yet.',
        padlockTasksTitle: 'Automations need an account',
        padlockTasksText: 'Sign in to set up automations.',
        padlockAppsTitle: 'Apps need an account',
        padlockAppsText: 'Sign in to connect your apps.',
        padlockSignIn: 'Sign in',
        padlockLater: 'Not now',
        teamDshReady: '{name} is ready in its own window.',
        teamDshOpen: 'Open',
        winTeam: 'Team',
        winYou: 'You',
        winAllowance: 'Allowance',
        winLast: 'Last {window}',
        winBack: 'Back {when}',
        winFull: 'Used up',
        winNone: 'No allowance',
        winPayment: 'Payment failed',
        winUsed: '{pct}% used',
        planManage: 'Manage',
        planAddBudget: 'Add budget',
        cueMemory: 'Team memory',
        cueMemoryOff: 'Team memory · personal off',
        cueMemoryTip: 'This team uses its shared lessons.',
        cueMemoryOffTip: 'Your personal memory is not used in a team, so your private notes never reach colleagues. Only lessons shared with the team are used here.',
        cueFolder: '{name} folder',
        cuePlaceholder: 'Message {name}…',
        cueHeading: 'What is {name} working on?',
        kyModelsCount1: '1 model · plan {plan}',
        mfaBlockedShort: 'Second factor required',
        mfaBlockedLong: '{name} asks its members for a second factor and you have none: set one up in your Kybernos account (Security), then reload.',
        mfaGraceShort: 'Second factor by {date}',
        mfaGraceLong: '{name} asks its members for a second factor: set one up in your Kybernos account (Security) before {date}, after that the team is closed to you.',
        themeLight: 'Light',
        themeDark: 'Dark',
        themeSystem: 'System',
        // ── One-button footer, menus, « Upgrade » dialog ──
        footSignInUp: 'Sign in / Sign up',
        footSyncSub: 'Sync your sessions',
        suTitle: 'My subscription',
        suPlanWord: 'Subscription',
        suCardWord: 'Card',
        suLoading: 'Loading…',
        suOpenWeb: 'Open the account page',
        suUnsupported: 'Your server cannot do this in the app yet. Use the account page.',
        suErrNetwork: 'The server is not answering.',
        suErrDisabled: 'This server sells no subscription.',
        suErrForbidden: 'Your account may not manage this subscription.',
        suErrRate: 'Too many requests. Wait a minute.',
        suErrProvider: 'The payment service is not answering. Try again in a moment.',
        suErrPastDue: 'A payment is overdue: update your card first.',
        suErrBusy: 'A change is already under way. Try again in a moment.',
        suErrNone: 'There is no current subscription.',
        suErrElsewhere: 'This subscription is managed where it was bought.',
        suErrTeam: 'A team’s subscription is managed on the website.',
        suErrEnded: 'Your session has ended. Sign in again.',
        suErrFailed: 'Something went wrong. Try again.',
        suFree: 'Free',
        suFreeLine: 'You pay nothing.',
        suSeePlans: 'See the plans',
        suAddBudget: 'Add budget',
        suName: '{name}',
        suPerMonth: '{name} · {price} a month',
        suPerYear: '{name} · {price} a year',
        suAmount: '{amount}',
        suBoughtApple: 'Bought on the App Store: change or stop it on your iPhone.',
        suBoughtGoogle: 'Bought on Google Play: change or stop it on your Android phone.',
        suGranted: 'Given to you: nothing to do on your side.',
        suNextPayment: 'Next payment: {amount} on {date}',
        suNextOn: 'Next payment on {date}',
        suActiveUntil: 'Active until {date}',
        suChange: 'Change plan',
        suStopsOn: '{name} stops on {date}',
        suStops: '{name} is stopping',
        suNoMoreCharge: 'You will not be charged again.',
        suResume: 'Resume {name}',
        suRefused: 'Payment refused',
        suRefusedPaused: 'Payment refused: Kaby is paused',
        suRefusedBefore: 'Update your card before {date}, or you move to Free.',
        suRefusedNow: 'Update your card, or you move to Free.',
        suRefusedFree: 'Payment refused: you are now on Free',
        suRefusedBack: 'Update your card to get {name} back.',
        suUpdateCard: 'Update my card',
        suWaiting: 'Waiting for payment',
        suCard: 'Bank card',
        suCardNumber: '{brand} •••• {last4}',
        suEdit: 'Edit',
        suInvoices: 'Invoices',
        suLastInvoice: 'Latest: {amount}, {date}',
        suSee: 'View',
        suStopRow: 'Stop the subscription',
        suStopRowSub: 'You keep {name} until the date paid for',
        suStop: 'Stop',
        suUsage: 'Your usage',
        suUsageSub: 'Last 30 days. The budget comes back little by little.',
        suUsageUnread: 'Your usage cannot be read right now.',
        suNoBudget: 'No budget yet.',
        suPotModels: 'AI',
        suPotCloud: 'Online computer',
        suPotConnectors: 'Linked apps',
        suUsedPct: '{pct}% used',
        suPotOver: 'Used up for now.',
        suPotOverBack: 'Used up. It starts coming back on {date}.',
        suPotPaused: 'Paused for a while.',
        suPotPausedUntil: 'Paused until {date}.',
        suPotAdded: 'Your added budget pays from here.',
        suAdded: 'Added budget',
        suNextExpiry: 'Next expiry: {date}',
        suGift: 'Welcome budget',
        suNoShare: '—',
        suGiftOver: 'used up',
        suUntil: 'Until {date}',
        suDelete: 'Delete my account',
        suDeleteStoreApple: 'First stop the subscription on your iPhone',
        suDeleteStoreGoogle: 'First stop the subscription in Google Play',
        suDeleteButton: 'Delete',
        suStopAsk: 'Stop {name}?',
        suStopNoPay: 'You will no longer pay for the subscription.',
        suStopKeepUntil: 'You keep {name} until {date}.',
        suStopKeep: 'You keep {name} until the date paid for.',
        suStopThenFree: 'Then you move to Free. Your chats stay.',
        suStopNowEnds: 'The subscription stops at once.',
        suStopNowFree: 'You move to Free. Your chats stay.',
        suStopNowInvoice: 'The open invoice will not be collected.',
        suStopKeepBudget: 'The budget you added can be used until its date.',
        suStopComputer: 'On Free, an online computer that is not used may be erased, with its files.',
        suStopYes: 'Yes, stop',
        suKeep: 'Keep {name}',
        suPageOpened: 'The page opened in your browser.',
        suPageHere: 'Open the page',
        menuSignup: 'Create an account',
        // ── The e-mail sign-in page ──
        siTitle: 'Sign in or create your account',
        siSub: 'One account for your computer and your phone. Try it without a bank card.',
        siGoogle: 'Continue with Google',
        siApple: 'Continue with Apple',
        siSoon: 'Soon',
        siOr: 'or',
        siEmail: 'Your e-mail',
        siContinue: 'Continue',
        siSending: 'Sending the code…',
        siCodeHint: 'We send you a 6-digit code. No password.',
        siGoOnBoth: 'By continuing, you accept the {terms} and the {privacy}.',
        siGoOnTerms: 'By continuing, you accept the {terms}.',
        siGoOnPrivacy: 'By continuing, you accept the {privacy}.',
        siYesBoth: 'You accept the {terms} and the {privacy}.',
        siYesTerms: 'You accept the {terms}.',
        siYesPrivacy: 'You accept the {privacy}.',
        siTermsLink: 'Terms of use',
        siPrivacyLink: 'Privacy policy',
        siCodeTitle: 'Check your e-mail',
        siCodeSent: 'We sent a 6-digit code to',
        siCodeLabel: '6-digit code',
        siChecking: 'Checking the code…',
        siResendIn: 'Send a new code in {n} s',
        siResend: 'Send a new code',
        siResent: 'A new code is on its way.',
        siWrongAddress: 'Wrong address?',
        siLastStep: 'One last step',
        siForAccount: 'To create your account with',
        siAccept: 'Accept and continue',
        siTermsMissing: 'The terms could not be loaded.',
        siCancel: 'Cancel',
        siSecondTitle: 'One more code',
        siSecondSub: 'Your account has a second lock. Type the 6 digits from your security app.',
        siBackupSub: 'Type one of your backup codes.',
        siBackupLabel: 'Backup code',
        siUseBackup: 'Use a backup code',
        siUseApp: 'Use my security app',
        siBrowser: 'Sign in with your browser',
        siBack: 'Back',
        siDone: 'You are signed in.',
        siNewDone: 'Your account is ready.',
        siBadEmail: 'This address does not look right.',
        siWrong: 'That code is not right. {n} tries left.',
        siWrongLast: 'That code is not right. 1 try left.',
        siWrongPlain: 'That code is not right.',
        siTooMany: 'Too many wrong tries. Ask for a new code.',
        siExpired: 'This code has expired. Ask for a new one.',
        siRate: 'Too many requests. Wait a minute, then try again.',
        siClosed: 'New accounts are closed for now.',
        siLocked: 'This account cannot be used for now.',
        siStartAgain: 'That took too long. Start again.',
        siBusy: 'A sign-in is already running. Wait a few seconds.',
        siOffline: 'The server did not answer. Check your connection.',
        siFailed: 'Something went wrong. Try again.',
        menuSeePlans: 'See plans',
        accountOpenFail: 'Your account page could not be opened. Try again in a moment.',
        accountOpened: 'Your account page is opening in your browser.',
        accountPopupBlocked: 'Your browser blocked your account page. Allow pop-ups for this address, then try again.',
        srvDownOpen: 'Your account page could not be opened: the server “{name}” ({host}) does not answer.',
        srvDownSignIn: 'The server “{name}” ({host}) does not answer. Check the connection, or choose another server, then try again.',
        srvSwitch: 'Switch server',
        accountNeedsVerify: 'Confirm your e-mail address first, then try again.',
        paTitle: 'Choose your plan',
        paLoading: 'Loading the plans…',
        paBack: 'Back',
        paMonthly: 'Monthly',
        paYearly: 'Yearly',
        paSaving: '−{pct}%',
        paPeriod: 'How to pay',
        paMinor: 'Under 18? Ask a parent to pay.',
        paFree: 'Free',
        paFreeTag: 'To try it out',
        paFreeKey: 'Your own API key (paid separately)',
        paFreeGift: '{amount} on the house, once',
        paFreeGiftNote: '{days} days, for AI, apps and the computer',
        paFreePhone: 'The link with your phone',
        paFreeStart: 'Start for free',
        paFreeNow: 'You are on Free: {amount} on the house for {days} days.',
        paFreeNowPlain: 'You are on Free.',
        paFreeAlso: 'Free: {amount} on the house for {days} days.',
        paTagPlus: 'For every day',
        paTagPro: 'To do more',
        paTagStarter: 'To get started',
        paTagMax: 'One budget, for everything',
        paPerMonth: '/ month',
        paEachMonth: 'Paid every month',
        paOnceAYear: '{total} in one payment, every year',
        paBudget: '{total} of budget every month',
        paSplit: 'AI {models} · computer {cloud} · apps {apps}',
        paSplitTel: 'AI {models} · computer {cloud} · apps {apps} · phone {tel}',
        paPool: 'One budget for AI, apps and phone',
        paPoolLevels: 'Budget size',
        paComputer: 'A computer online, within its budget',
        paLimits: 'Limits per 5 hours, per day and per week',
        paTimes: 'About {times} times more budget',
        paAllOf: 'Everything in {name}',
        paChoose: 'Choose {name}',
        paChooseYear: 'Choose {name} · {total} a year',
        paCurrent: 'Your current plan',
        paOpening: 'Opening…',
        paMore: 'Need more?',
        paRate: '{price} = {budget} of budget',
        paRateMonths: '{price} = {budget} of budget, valid for {months} months',
        paOther: 'Other',
        paAdd: 'Add',
        paIncluded: 'The budget in $ is included in the price: you do not pay it on top.',
        paRenews: 'Renews automatically. To stop: account menu, “My subscription”.',
        paTaxIn: 'Taxes included',
        paTaxOut: 'Before taxes',
        paInDollars: 'See prices in dollars',
        paInEuros: 'See prices in euros',
        paInOther: 'See prices in {currency}',
        paNoSale: 'This server is not selling anything right now.',
        paPastDue: 'A payment was declined. Sort it out first.',
        paBoughtApple: 'Your subscription was bought in the App Store: change it there.',
        paBoughtGoogle: 'Your subscription was bought in Google Play: change it there.',
        paGranted: 'Your plan was given to you: there is nothing to pay.',
        paMine: 'My subscription',
        paOnWeb: 'Open the website',
        paRetry: 'Retry',
        paTopTitle: 'Add budget',
        paTopText: '{price} paid = {budget} of budget, for AI, the computer and apps.',
        paTopWhen: 'It takes over when a limit of your plan is reached.',
        paTopNow: 'You can use it right away.',
        paTopValid: 'Valid for {months} months.',
        paAmount: 'Amount',
        paCustom: 'Another amount, from {min} to {max}',
        paCustomBad: 'Type a whole number from {min} to {max}.',
        paPay: 'Pay {price}',
        paPayPlain: 'Pay',
        paStripe: 'You type your bank card on the Stripe page.',
        paNoTopupSale: 'This server does not sell extra budget.',
        paWaitTitle: 'One step left: pay',
        paWaitOpened: 'The secure payment page (Stripe) has opened.',
        paWaitHere: 'Open the secure payment page (Stripe).',
        paWaitNothing: 'Nothing is paid until you confirm over there.',
        paOrderMonth: '{name} · {price} a month',
        paOrderYear: '{name} · {price} a year',
        paOrderSplit: 'Every month: AI {models} · computer {cloud} · apps {apps}',
        paOrderSplitTel: 'Every month: AI {models} · computer {cloud} · apps {apps} · phone {tel}',
        paOrderPool: 'Every month: {total} of budget, for everything',
        paOrderTopup: '{budget} of budget · {price}',
        paOrderOnce: 'Paid once',
        paCheck: 'I have paid: check',
        paChecking: 'Checking…',
        paOpenPage: 'Open the payment page',
        paReopen: 'Reopen the page',
        paReopenPay: 'Reopen the payment page',
        paCancel: 'Cancel',
        paCancelling: 'Cancelling…',
        paOnce: 'The payment page stays open for 35 minutes: pay only once.',
        paNotYetTitle: 'We do not see your payment yet',
        paNotYetText: 'If you have just paid, wait a minute and check again.',
        paNotYetOnce: 'If you have already confirmed, do not pay a second time.',
        paCheckAgain: 'Check again',
        paReopened: 'The payment page is opening in your browser.',
        paCantReopen: 'The payment page cannot be reopened any more. Check whether your payment went through.',
        paDoneSub: 'Paid: you are on {name}',
        paDoneSubPlain: 'Paid',
        paDoneTopup: '{amount} added',
        paDoneTopupPlain: 'Budget added',
        paRowEachMonth: 'Every month',
        paOfBudget: '{total} of budget',
        paRowModels: 'of which AI',
        paRowCloud: 'of which computer online',
        paRowApps: 'of which connected apps',
        paRowTel: 'of which phone',
        paRowNext: 'Next payment',
        paOnDate: '{price} on {date}',
        paRowPaid: 'Paid',
        paRowUntil: 'Valid until',
        paValue: '{value}',
        paDoneBack: 'Back to my message',
        paDoneSee: 'See my subscription',
        paClosedTitle: 'Nothing was paid',
        paClosedText: 'The payment page is closed.',
        paCancelledText: 'The payment is cancelled.',
        paSeeOffers: 'See the plans',
        paGoneTitle: 'Payment not found',
        paGoneText: 'The server cannot find this payment. If you have paid, look at “My subscription”.',
        paErrNetwork: 'The server is not answering. Check your connection, then try again.',
        paErrUnsupported: 'Buying inside the app is not possible with this server yet.',
        paErrDisabled: 'This server does not take payments yet.',
        paErrForbidden: 'This account cannot pay here.',
        paErrTeam: 'A team’s subscription is managed on the website.',
        paErrRate: 'Too many tries. Wait a minute, then try again.',
        paErrProvider: 'The payment service is not answering. Try again in a moment.',
        paErrEnded: 'Your session has ended. Sign in again.',
        paErrNoSpace: 'This account can’t buy anything on this server.',
        paErrSubscribed: 'You already have a subscription. Manage it in “My subscription”.',
        paErrCurrency: 'Your account pays in another currency. The prices now show the other one: choose again.',
        paErrNoTopup: 'Extra budget cannot be used on this account.',
        paErrRefused: 'The server refuses this purchase. Check your choice, then try again.',
        paErrFailed: 'That did not work. Try again.',
        paAskLevel: 'Switch to {name}?',
        paAskYear: 'Pay {name} yearly?',
        paAskMonth: 'Pay {name} monthly?',
        paRowToday: 'Charged today',
        paOnCard: '{price} (card •••• {last4})',
        paRowThen: 'Then',
        paEveryMonth: '{price} every month',
        paEveryYear: '{price} every year',
        paRowNow: 'From now on',
        paEachMonthPrice: '{price} a month',
        paEachYear: '{price} a year',
        paAskStops: 'Your subscription stops on {date}: this change does not restart it.',
        paKeep: 'Keep {name}',
        paKeepYear: 'Keep yearly',
        paKeepMonth: 'Keep monthly',
        paRenewalStopping: 'Your subscription already stops on {date}. After that date, take the monthly plan.',
        paRenewalOn: 'Switching to monthly happens at your renewal, and this server cannot schedule it yet. Nothing changes: your yearly plan goes on until {date}.',
        paRenewal: 'Switching to monthly happens at your renewal, and this server cannot schedule it yet. Nothing changes for now.',
        paRowFrom: 'From {date}',
        paLaterLevel: 'You keep {name} until {date}, then the change applies. Nothing is charged or refunded.',
        paLaterMonthly: 'You keep paying yearly until {date}, then monthly. Nothing is charged or refunded.',
        paLaterPlain: 'The change applies at the end of the period already paid. Nothing is charged or refunded.',
        paLaterStopping: 'Your subscription stops on {date}. To choose what comes after, resume it first in My subscription.',
        paDoLater: 'Switch on {date}',
        paKeptYear: 'Your billing stays yearly.',
        paDoYear: 'Switch to yearly',
        paDoMonth: 'Switch to monthly',
        paDoLevel: 'Switch to {name}',
        paChangeNotNow: 'This change is not possible right now. Nothing was charged.',
        paNoRefund: 'The change applies at once. What you have already paid for {name} is not refunded.',
        paPayYear: 'Pay {price} and switch to yearly',
        paPayMonth: 'Pay {price} and switch to monthly',
        paPayLevel: 'Pay {price} and switch to {name}',
        paChNone: 'You no longer have a subscription. Choose a plan.',
        paChElsewhere: 'This subscription is not managed here.',
        paChPastDue: 'A payment was refused. Change your card first.',
        paChSame: 'You already have this plan.',
        paChBusy: 'A change is already in progress. Try again in a moment.',
        paCodeLabel: 'Promo code',
        paCodeApply: 'Apply',
        paCodeInvalid: 'This code is unknown, expired or already used.',
        paChDeclined: 'Your card was declined. Nothing changed.',
        paChBank: 'Your bank asks for a confirmation that cannot be done here. Nothing changed. Try another card.',
        paChUnsupported: 'Changing plans is not possible with this server yet.',
        paChRefused: 'This change cannot be made here.',
        paChUnknown: 'No answer came back: the change may have been made. Look at your subscription before trying again.',
        paChPreviewFailed: 'The amount could not be worked out. Try again.',
        paRecalc: 'The amount was worked out again. Check it before going on.',
        paCalculating: 'Working out the amount…',
        paChanging: 'Changing…',
        paChCard: 'Change card',
        paChLook: 'See my subscription',
        paChStopping: 'Your subscription stops at the end of its period. Resume it first, then choose what comes after.',
        paDoneChange: 'Done: you are on {name}',
        paDoneLater: 'Done: you move to {name} on {date}',
        bgAdd: 'Add budget (from {price})',
        bgKey: 'Use my own API key (billed apart)',
        bgGiftOver: 'Your free budget is used up',
        bgNone: 'Your budget is used up',
        bgOverText: 'To go on, take a plan or add budget.',
        bgLowPct: 'You have used {pct}% of your free budget.',
        bgLowText: 'To go on after that, choose a plan or add budget.',
        bgLater: 'Later',
        bgPaused: 'Short pause: a lot of use in a short time',
        bgPausedAt: 'Kaby comes back on its own at {time}.',
        bgPausedUntil: 'Kaby comes back on its own on {date}.',
        bgPausedText: 'Kaby comes back on its own a little later.',
        bgOut: 'Your AI budget is used up',
        bgOutBack: 'It starts to come back on {date}.',
        bgOutText: 'It does not come back on its own.',
        bgRestBoth: 'Your online computer and your apps still work.',
        bgRestCloud: 'Your online computer still works.',
        bgRestApps: 'Your apps still work.',
        bgLineGiftPct: 'Free budget: {pct}% used',
        bgLineGiftOver: 'Free budget: used up',
        bgLineAdded: 'Added budget: {left}',
        bgLineAiPct: 'AI budget: {pct}% used',
        bgAlert: 'Your budget',
        oaRegion: 'What Kaby wants to send',
        oaEmail: 'Kaby wants to send an email',
        oaReply: 'Kaby wants to reply to an email',
        oaCall: 'Kaby wants to place a call',
        oaVoice: 'Kaby wants to call you to record your voice',
        oaSpokes: 'Kaby wants to change what your number says',
        oaGreeting: 'Greeting',
        oaDigits: 'Keys pressed',
        oaBrief: 'What it knows',
        oaVoiceNote: 'Speak for 15 to 30 seconds after the beep. Your voice becomes this number’s voice for its next calls.',
        oaFrom: 'From',
        oaTo: 'To',
        oaSubject: 'Subject',
        oaFiles: 'Attachments',
        oaPurpose: 'Purpose of the call',
        oaPrice: 'Price',
        oaBlocked: 'Nothing was called: this is a premium-rate, special-tariff or short number, which cannot be called from your number.',
        oaAllow: 'Allow',
        oaDeny: 'Deny',
        oaSent: 'Sent.',
        oaDenied: 'Denied: nothing was sent.',
        oaLate: 'Already answered, or expired.',
        oaFailed: 'Nothing was sent ({code}).',
        // What the chosen cloud computer asks before an action that leaves it (a mission from this chat, « mixed » rule).
        caTitle: 'Your cloud computer asks for your OK',
        caShell: 'Run a command',
        caWrite: 'Write a file',
        caEdit: 'Edit a file',
        caConnector: 'Use a connected app',
        caOther: 'An action that leaves the computer',
        caWhat: 'What it will do:',
        caAllow: 'Allow',
        caAllowTurn: 'Allow for the whole mission',
        caDeny: 'Deny',
        caAllowed: 'Allowed: the computer carries on.',
        caDenied: 'Denied: the computer will not do it.',
        caLate: 'Already answered, or expired.',
        caFailed: 'Answer not sent ({code}).',
        caRegion: 'OKs your cloud computer asks for',
        ctRegion: 'Cloud tasks',
        ctSummary: 'Cloud tasks · {n} running · {d} finished',
        ctDismiss: 'Clear',
        ctWaiting: 'Waiting',
        ctRunning: 'Running',
        ctDone: 'Done',
        ctFailed: 'Failed',
        ctStopped: 'Stopped',
        ctStopping: 'Stopping',
        ctLaunch: 'Run in the cloud',
        ctLaunchTitle: 'Run {name} in the cloud',
        ctLaunchWhere: 'On your cloud computer “{c}”. Its roles work side by side; follow the task in the “Cloud tasks” card above the message box.',
        ctLaunchNoComputer: 'First choose your cloud computer in the “Run on” menu of a chat.',
        ctLaunchMission: 'The mission',
        ctLaunchPlaceholder: 'What the team must do, and what it must hand back.',
        ctLaunchSend: 'Send',
        ctLaunchCancel: 'Cancel',
        ctLaunchSending: 'Sending…',
        ctLaunchSent: 'Sent. Follow it in the “Cloud tasks” card.',
        ctLaunchDefault: 'These roles use your default model (theirs is only on your Mac): {r}.',
        ctLaunchFailed: 'Not sent: {why}',
        ctRoleWaiting: 'not started yet',
        ctRoleWorking: 'working',
        ctRoleDone: 'done',
        ctRoleDefault: 'default model (its own is only on your Mac)',
        ctRoleUsed: 'Used: {x}',
        ctTeamRoles: 'Roles',
        ctStepRun: 'Runs a command: {x}',
        ctStepWrite: 'Writes {x}',
        ctStepRead: 'Reads {x}',
        ctStepSkill: 'Opens the skill {x}',
        ctStepAgent: 'Hands a part to an agent: {x}',
        ctStepImage: 'Makes a picture',
        ctStepVideo: 'Makes a video',
        ctStepAudio: 'Makes a sound',
        ctStepSearch: 'Searches the web',
        ctStepPage: 'Reads a web page',
        ctStepApp: 'Uses a connected app: {x}',
        ctStepPublish: 'Puts a page online: {x}',
        ctStepOther: 'Works ({x})',
        ctSince: 'for {m} min',
        ctTook: 'in {m} min',
        ctStop: 'Stop',
        ctStopFailed: 'Not stopped ({code}).',
        ctAnswer: 'Answer:',
        ctFiles: 'Files back:',
        ctNoStep: 'No step yet.',
        ctOpen: 'Show details',
        ctClose: 'Hide',
        ctEndedTitle: 'Cloud task finished',
        // Settings > Account: « My account » and « Referral » (what the web app says, in this bundle's voice).
        myaNav: 'My account',
        myaLead: 'Your Kybernos account: plan, sign-in, devices and data. What commits your account is changed on the web.',
        myaSignedOut: 'Sign in from the account menu, bottom left, to see your account.',
        myaOut: 'You are signed out',
        myaLoading: 'Loading your account…',
        myaFailed: 'Your account could not be loaded',
        srvDownRead: 'The server “{name}” ({host}) does not answer.',
        myaTryLater: 'Kybernos did not answer properly. Try again in a moment.',
        myaEdit: 'Edit',
        myaSignedIn: 'Signed in',
        myaPlan: 'Plan',
        myaUsed: '{n}% used.',
        myaLeft: '{n}% of your {window} allowance is left.',
        myaUsedUp: 'Allowance used up.',
        myaNoAllowance: 'No included allowance.',
        myaOnCredit: 'No budget included each month: your added budget pays.',
        myaUsedOnCredit: 'Your {window} limit is reached: your added budget pays.',
        myaPlanUnknown: 'Your plan could not be read.',
        myaPlanWeb: 'Your plan is managed on the web.',
        myaManage: 'Manage',
        myaPassword: 'Password',
        myaPwSet: 'Set.',
        myaPwNone: 'This account has no password.',
        myaPwSetAction: 'Set a password',
        myaPwChange: 'Change',
        myaMfa: 'Second factor',
        myaMfaOn: 'On.',
        myaMfaOff: 'Off. A code from an app on your phone, asked when you sign in.',
        myaMfaNeedsPassword: 'Off. It needs a password first.',
        myaTurnOn: 'Turn on',
        myaDevices: 'Devices',
        myaDevicesHint: 'Where your account is signed in.',
        myaDevicesUnknown: 'The list could not be read.',
        myaBrowser: 'Web browser',
        myaDevice: 'Device',
        myaThisDevice: 'This device',
        myaSignedOn: 'signed in {date}',
        myaLastUsed: 'last used {date}',
        myaUsedToday: 'last used today',
        myaUsedYesterday: 'last used yesterday',
        myaClientApp: 'Kybernos app',
        myaMoreDevices: 'and {n} more',
        myaData: 'Your data',
        myaDataHint: 'Kept on your Kybernos account.',
        ysTitle: 'Your setup',
        ysText: 'Kept on each of your computers: AI Agent Teams, skills, lessons, workspaces, databases and automations.',
        ysOff: 'Your setup cannot be read right now.',
        ysListOff: 'Your cloud computers cannot be listed right now.',
        ysThis: 'This computer',
        ysHere: 'This computer',
        ysState_awake: 'Awake',
        ysState_asleep: 'Asleep',
        ysState_waking: 'Waking up',
        ysState_winding_down: 'Going to sleep',
        ysState_off: 'Off',
        ysNotSeen: 'Not looked at yet',
        ysSeen: 'seen {date}',
        ysNothing: 'Nothing to copy yet',
        ysNothingText: 'Your AI Agent Teams, skills, lessons, databases and automations will show here once you have some.',
        ysCopyTo: 'Copy to…',
        ysCopyFrom: 'Copy from {from} to another computer',
        ysNone: 'Keep working when this computer is off',
        ysNoneText: 'A cloud computer runs your agents and automations around the clock. Your setup can be copied to it.',
        ysNew: 'New computer',
        ysNewOne: 'Another cloud computer',
        ysNewOneText: 'Order it on the web, then come back here to copy your setup to it.',
        ysFile: 'As a file',
        ysFileText: 'To keep, or to open on a computer that has another account.',
        ysDownload: 'Download',
        ysImport: 'Import',
        ysLastImport: 'A setup was imported on {date}',
        ysLast: '{from} was copied to {to} on {date}',
        ysSee: 'See',
        ysBack: 'Back',
        ysSteps: 'Steps',
        ysS_what: 'What',
        ysS_where: 'Where',
        ysS_copy: 'Copy',
        ysS_protect: 'Protect',
        ysS_download: 'Download',
        ysWhat: 'What to copy',
        ysWhatText: 'Nothing is removed from {from}.',
        ysFrom: 'From',
        ysLookTitle: 'See what is on {from}',
        ysLookText: 'It takes a few seconds.',
        ysLookAsleep: 'It will wake up for this, which can take a minute.',
        ysLook: 'Look',
        ysLooking: 'Looking at {from}…',
        ysAlready: 'Already in your account:',
        ysAlreadyText: 'your plan, its models and your memories. They follow you on every computer.',
        ysStays: 'Stays on {from}',
        ysOfGroups: '{n} of {total} selected',
        ysContinue: 'Continue',
        ysWait: 'One moment…',
        ysWhere: 'Where to put it',
        ysWhereText: 'Choose one computer. You can copy to another one afterwards.',
        ysPickOne: 'Choose a computer',
        ysFree: '{size} free',
        ysSafe: 'Nothing is overwritten',
        ysSafeText: 'What is already on {to} stays. If a name is taken, both are kept. A safety copy is made first.',
        ysWakes: 'It will wake up for the copy.',
        ysTight: 'Not enough room on {to}',
        ysTightText: '{need} are needed for the copy and its safety copy, {free} are free.',
        ysLess: 'Choose less',
        ysFromTo: '{from} to {to}',
        ysKeepOn: 'Keep this computer on during the copy.',
        ysCopy: 'Copy',
        ysCopying: 'Copying {from} to {to}',
        ysImporting: 'Importing your setup',
        ysUndoing: 'Undoing the copy on {to}',
        ysKeepWorking: 'You can keep working, or leave this page.',
        ysP_pack: 'Pack what is on {from}',
        ysP_send: 'Send it, encrypted',
        ysP_apply: 'Put it in place on {to}',
        ysP_check: 'Check that everything arrived',
        ysStepDone: 'Done',
        ysStop: 'Stop the copy',
        ysHide: 'Back to My account',
        ysStopped: 'The copy was stopped',
        ysFailTitle: 'It did not work',
        ysUnchanged: '{to} is as it was before.',
        ysCopied: '{from} is copied to {to}',
        ysImported: 'Your setup is here',
        ysAllThere: 'Everything was already there: nothing had to be copied.',
        ysSame: '{n} were already there.',
        ysDone: 'Done',
        ysUndo: 'Undo this copy',
        ysUndoAsk: 'Undo this copy?',
        ysUndoAskText: 'What was added on {to} is removed. What you changed there since stays.',
        ysUndoFirst: 'Its automations run on this computer again.',
        ysUndoYes: 'Undo the copy',
        ysUndoNo: 'Keep it',
        ysUndone: 'The copy is undone',
        ysUndoneText: '{to} is as it was before.',
        ysUndoneKept: 'These were changed since the copy, so they were kept.',
        ysNoSafety: 'No safety copy',
        ysNoSafetyText: 'There was not enough room to make one. « Undo this copy » still works.',
        ysBoth: 'Kept twice',
        ysBothText: 'The name was taken, so what arrived has a new one.',
        ysAutos: 'Where your automations run',
        ysAutosText: 'Each one runs in a single place, so nothing is done twice.',
        ysAutoHere: 'Runs on {from}. Paused on {to}.',
        ysAutoThere: 'Runs on {to}. Paused on {from}.',
        ysAutoAsk: 'Asks you before acting: {to} cannot ask yet, so it stays on {from}.',
        ysThisLow: 'this computer',
        ysAutoApprove: 'Not approved yet: approve it in Automations first.',
        ysAutoFail: 'It could not be moved. It still runs where it was.',
        ysRunOn: 'Run on {to}',
        ysRunAll: 'Run all {n} on {to}',
        ysBring: 'Bring back',
        ysPaused: 'Automations are paused',
        ysPausedText: 'They still run on {from}. Turn on the ones you want on {to} in Automations, and turn them off where they came from.',
        ysPausedImport: 'Check them in Automations, then turn on the ones you want.',
        ysPausedShort: 'Automations arrive paused.',
        ysConnect: 'Connect again',
        ysConnectText: 'Passwords and keys are never copied.',
        ysConnectKeys: 'On {to}, connect your AI providers and your apps again if your agents use them.',
        ysLeftOut: 'Left out',
        ysInstructions: 'Your instructions',
        ysNChats: 'Chats',
        ysNChatsText: 'They stay where you had them.',
        ysNFiles: 'Files of your workspaces',
        ysNFilesText: 'The workspaces are copied, not the files in their folders.',
        ysNVault: 'Vault',
        ysNVaultText: 'It stays on the computer where you filled it in.',
        ysNKeys: 'Connections and keys',
        ysNKeysText: 'Never copied: you connect again on the other computer.',
        ysNLocal: 'Local models',
        ysNLocalText: 'They need the hardware of this computer.',
        ysG_teams: 'AI Agent Teams',
        ysG_skills: 'Skills',
        ysG_lessons: 'Lessons and instructions',
        ysG_workspaces: 'Workspaces',
        ysG_dbs: 'Databases',
        ysG_automations: 'Automations',
        ysG_settings: 'AI routing choices',
        ysD_teams: 'Their agents, roles and files.',
        ysD_skills: 'What your agents know how to do.',
        ysD_lessons: 'What Kaby learned with you.',
        ysD_workspaces: 'Names, instructions and settings. The files stay.',
        ysD_dbs: 'Tables and what they hold.',
        ysD_automations: 'They arrive paused, so nothing runs twice.',
        ysD_settings: 'What Auto Mode may choose.',
        ysN_teams: '{n} AI Agent Teams',
        ysN_teams1: '1 AI Agent Team',
        ysN_skills: '{n} skills',
        ysN_skills1: '1 skill',
        ysN_lessons: '{n} lessons',
        ysN_lessons1: '1 lesson',
        ysN_workspaces: '{n} workspaces',
        ysN_workspaces1: '1 workspace',
        ysN_dbs: '{n} databases',
        ysN_dbs1: '1 database',
        ysN_automations: '{n} automations',
        ysN_automations1: '1 automation',
        ysUnitKB: 'KB',
        ysUnitMB: 'MB',
        ysUnitGB: 'GB',
        ysW_secret: 'Looks like it holds a password or a key, so it was not taken.',
        ysW_shipped: 'Comes with Kybernos: the other computer has its own.',
        ysW_name: 'Its name cannot be used on another computer.',
        ysW_too_large: 'Too large for the copy.',
        ysW_unreadable: 'It could not be read.',
        ysW_hosted: 'Already hosted in the cloud: connect to it from the other computer.',
        ysW_webhook: 'Started by a web address that belongs to this computer.',
        ysW_elsewhere: 'It already runs on another computer.',
        ysW_no_room: 'There is no room left for it there.',
        ysW_no_team: 'Its team was not copied.',
        ysW_kept_here: 'The other computer already has its own, which was kept.',
        ysW_second_business: 'The other computer already has its business database, which was kept.',
        ysW_invalid: 'It is damaged, so it was not taken.',
        ysProtect: 'Protect your file',
        ysProtectText: 'The file holds your databases and your lessons. With a passphrase, only you can open it.',
        ysPass: 'Passphrase',
        ysPassAgain: 'The same again',
        ysPassHint: '12 characters at least. Kybernos cannot find it again for you.',
        ysPassShort: '12 characters at least.',
        ysPassDiffer: 'The two are not the same.',
        ysNoKey: 'No password and no key inside.',
        ysNoPass: 'Without a passphrase',
        ysBare: 'Download without protection?',
        ysBareTitle: 'Anyone who has the file can read it',
        ysBareText: 'That includes your databases and your lessons.',
        ysBareNo: 'Add a passphrase',
        ysBareYes: 'Download anyway',
        ysSaved: 'Your setup is saved',
        ysUse: 'To use it',
        ysUseText: 'On the other computer: Settings, My account, Your setup, Import.',
        ysNotIn: 'Not in the file',
        ysNotInText: 'Your chats, the files of your workspaces, your passwords and your keys.',
        ysImportTitle: 'Import a setup',
        ysImportText: 'You see what is inside before anything changes.',
        ysDrop: 'Drop a .kybernos file here',
        ysChoose: 'Choose a file',
        ysReading: 'Reading…',
        ysUnlock: 'Open the file',
        ysOpen: 'Open',
        ysInside: 'What is inside',
        ysMadeMine: 'Made on {date} on {from}.',
        ysMadeOther: 'Made on {date} on {from}, with another account.',
        ysOther: 'This file is not from your account',
        ysOtherText: 'Skills and automations tell your agents what to do. Read them, then turn on only what you trust.',
        ysRead: 'Read',
        ysClose: 'Close',
        ysE_failed: 'Something went wrong. Try again in a moment.',
        ysE_offline: 'Kybernos does not answer on this computer. Try again in a moment.',
        ysE_busy: 'A copy is already running. Wait for it to end.',
        ysE_not_connected: 'Sign in to your Kybernos account first.',
        ysE_no_computer: 'This cloud computer is not on your account any more.',
        ysE_update_needed: 'Needs its next update before it can copy a setup.',
        ysE_no_room: 'There is not enough room on the computer.',
        ysE_stopped: 'Nothing was changed on the other computer.',
        ysE_not_answering: 'The cloud computer did not answer in time. Look at it before you try again: part of the work may have been done.',
        ysE_unreachable: 'Kybernos cannot be reached. Check your connection.',
        ysE_interrupted: 'The app was closed during the copy. What had started on this computer was taken back.',
        ysE_nothing_to_undo: 'There is nothing left to undo.',
        ysE_not_stoppable: 'Too late to stop: it is being put in place. You can undo it afterwards.',
        ysE_passphrase_needed: 'This file needs its passphrase.',
        ysE_passphrase_short: 'The passphrase needs 12 characters at least.',
        ysE_passphrase_wrong: 'This is not the passphrase of this file.',
        ysE_damaged: 'The file is damaged. Nothing was changed.',
        ysE_not_a_setup: 'This is not a Kybernos setup file.',
        ysE_newer_version: 'This file was made by a newer Kybernos. Update this one first.',
        ysE_too_large: 'This is too large: 500 MB at most. Choose less.',
        ysE_upload_cut: 'The file did not arrive whole. Try again.',
        ysE_update_server: 'Kybernos servers do not offer this yet.',
        ysE_feature_not_in_plan: 'Your plan does not include this.',
        ysE_insufficient_quota: 'Your plan is used up for now. It works again when it renews.',
        myaExport: 'Export my data',
        myaExportText: 'One file with everything your account holds.',
        myaExportAction: 'Export',
        myaDelete: 'Delete my account',
        myaDeleteText: 'Removes your account and your data. It cannot be undone.',
        myaDeleteAction: 'Delete',
        myaWebNote: 'Buttons marked ↗ open your browser, already signed in: what commits your account is changed there.',
        myaSupport: 'Support and legal',
        myaTerms: 'Terms of use',
        myaPrivacy: 'Privacy',
        myaWebHint: 'Opens in your browser',
        rfpNav: 'Referral',
        rfpLead: 'Your referral code and link, what they brought you, and the box to use a code.',
        rfpSignedOut: 'Sign in from the account menu, bottom left, to see your code.',
        rfpLoading: 'Loading your referral code…',
        rfpFailed: 'Your referral code could not be loaded',
        rfpRunning: 'Offer running',
        rfpOkTitle: 'The code was accepted',
        rfpOffTitle: 'No referral offer can be used right now',
        rfpOffer: 'You and the person you invite may each get {amount} of budget',
        rfpForever: 'The budget does not expire.',
        rfpValid1: 'The budget lasts 1 day.',
        rfpValid: 'The budget lasts {days} days.',
        rfpEnds: 'The offer runs until {date}.',
        rfpLimits: 'Limits apply.',
        rfpCapped: 'Using your code earns nothing at the moment.',
        rfpCapZero: 'Your code has reached the number of people it can bring.',
        rfpCap1: 'Up to 1 more person',
        rfpCap: 'Up to {n} more people',
        rfpNone: 'When an offer can be used, your code will show here.',
        rfpCode: 'Your code',
        rfpLink: 'Your link',
        rfpCopy: 'Copy',
        rfpCopyLink: 'Copy link',
        rfpHeroOn: 'Invite your friends, you each get {amount}',
        rfpHeroOff: 'Invite your friends to Kybernos',
        rfpYouGet: 'You',
        rfpYouGetText: '{amount} of budget for each friend who uses your link.',
        rfpTheyGet: 'Your friend',
        rfpTheyGetText: '{amount} of budget when they sign up with your link.',
        rfpCopyInvite: 'Copy invitation link',
        rfpShareWeb: 'Share on web',
        rfpShareMobile: 'Share on mobile',
        rfpShareOn: 'Share on {where}',
        rfpScan: 'Scan this code with a phone: it opens your invitation link.',
        rfpMailTitle: 'Invite by e-mail',
        rfpMailLabel: 'Your friend’s e-mail address',
        rfpMailDo: 'Prepare the e-mail',
        rfpMailNote: 'Your mail app opens with the message ready: you send it yourself.',
        rfpMailBad: 'That does not look like an e-mail address.',
        rfpMailSubject: 'An invitation to Kybernos',
        rfpHistory: 'Your invitations',
        rfpShare: 'Share',
        rfpShareText: 'Try Kybernos with my invitation link:',
        rfpCopiedCode: 'Your code is copied.',
        rfpCopiedLink: 'Your link is copied.',
        rfpCopyFailed: 'Copying did not work here. The text is selected: copy it with your keyboard.',
        rfpBrought: 'What your code brought',
        rfpNobody: 'Nobody has used your code yet.',
        rfpUsed1: '1 person used it · {amount} of budget earned.',
        rfpUsed: '{n} people used it · {amount} of budget earned.',
        rfpGone: 'Deleted account',
        rfpUsedOn: 'Used your code on {date}',
        rfpMore: 'and {n} more',
        rfpReferred: 'Your account has already used a referral code.',
        rfpHaveTitle: 'Have a code?',
        rfpHaveText: 'An account can use one code, once, soon after it is created.',
        rfpHaveLabel: 'Referral code',
        rfpHaveDo: 'Use this code',
        rfpHaveEmpty: 'Type the code first.',
        rfpUsing: 'Using the code…',
        rfpOk: '{amount} of budget was added to your account, and the same to the person the code belongs to.',
        rfpOkUntil: 'The budget can be used until {date}.',
        rfpErrInvalid: 'That code cannot be used. Check that you typed it right; if you did, it is not one you can use.',
        rfpErrEmail: 'This e-mail address is not accepted for referral rewards. To receive one, use an address you keep (not a throw-away one).',
        rfpErrVerify: 'Confirm your e-mail address first, then use the code.',
        rfpErrNotNew: 'A code can only be used soon after an account is created, and this account is past that. Nothing was added.',
        rfpErrAlready: 'A code has already been used for this account or this e-mail address, and it can be used only once.',
        rfpErrNoOffer: 'When you tried, no referral offer was running, so nothing was added and nothing was used up.',
        rfpErrExhausted: 'When you tried, the offer had no place left, so nothing was added and nothing was used up.',
        rfpErrDaily: 'Today’s limit of referral rewards has been reached, so nothing was added. Try again later.',
        rfpErrCap: 'This code has already brought as many people as it may, so nothing was added.',
        rfpErrNetwork: 'This code cannot be used from this connection, so nothing was added.',
        rfpErrRate: 'Too many tries with referral codes. Wait a while (up to an hour) before trying again.',
        rfpErrBusy: 'Rewards are being paid out right now, so nothing was added. Try again in a moment.',
        rfpErrUnknown: 'The server did not answer properly, so we cannot tell whether the code was used. Try again: if it was used, you will be told.',
        rfpErrBrowser: 'The server asks for this to be done on the web: open the Referral page.',
        rfpOpenWeb: 'Open on the web',
        rfpOnWebTitle: 'Your referral link is on your account',
        rfpOnWeb: 'A cloud computer cannot read it. Open the Referral page on the web to copy your link.',
        kyGuidNote: 'The instruction of your field, added to new chats. Edit it or remove it: it is an instruction, not a guarantee.',
        kyGuidReset: 'Use the field’s text',
        kyGuidRemove: 'Remove',
        kyGuidRemoved: 'Removed: Kaby adds nothing.',
        kyInstrTitle: 'Custom instructions',
        kyInstrPh: 'Be direct. Short sentences…',
        kyInstrNote: 'Kept on this computer: every agent reads them, in new chats.',
        kyFieldTitle: 'Your field',
        kyFieldSub: 'How Kaby works for you: your trade, what is confidential, what it must never do.',
        kyInstrSub: 'How you want to be answered.',
        kyShared: 'Shared with all agents',
        kySugAddMine: 'Add to my custom instructions',
        kySugNotNow: 'Not now',
        kyMovedBanner: 'Your field and custom instructions moved here (they were in Settings).',
        kyMovedBannerNote: 'They are the same settings, now on the page of the agent every new chat opens.',
        kyInstrNone: 'The instructions file could not be read on this computer.',
        kySugTitle: 'Kaby suggests adding this',
        kySugHeading: 'Learned from your work',
        kySugEdit: 'Edit',
        kySugNote: 'From « Learn my business ». It becomes plain text in the box above: edit or delete it whenever you want.',
        kyInstrErr: 'Not saved: {why}.',
        kyWhyReserved: 'the text contains a reserved Kybernos marker',
        kyWhyDamaged: 'the Kybernos section of AGENTS.md is damaged: fix or delete it by hand',
        kyWhyLong: 'the text is longer than {max} characters',
        kyWhyUnreadable: 'the file could not be read',
        kyWhyWrite: 'the file could not be written',
        kySave: 'Save',
        kySaving: 'Saving…',
        kySaved: 'Saved ✓',
        kyModelsTitle: 'Models',
        kyModelsCount: '{n} models · plan {plan}',
        kyModelsNone: 'No models imported',
        kyLastOn: 'last import on {date}',
        kyModelsWarn: 'Partial import: the provider route could not be written to settings — "Re-import" tries again.',
        kyModelsFail: 'Re-import failed — try again.',
        kyImport: 'Import models',
        kyReimport: 'Re-import',
        kyImporting: 'Importing…',
        kyChatsTitle: 'Kybernos chats',
        kyChatsNote: 'Sends the title and date of your Kybernos chats (never what is said in them) to your Kybernos account, so you find them in the web app. Nothing is sent until you confirm.',
        kyChatsSend: 'Send Kybernos chats',
        kyChatsAsk: 'Send the list now?',
        kyChatsYes: 'Yes, send',
        kyChatsNo: 'Cancel',
        kyModelsAuto: 'The list updates by itself when your plan or your server changes.',
        kyChatsSending: 'Sending…',
        kyChatsLast: 'Last send',
        kyChatsFail: 'Send failed — try again.',
      },
    }

    // Publish the bundle vocabulary for the Language page's translation corpus
    // (window.__KB_I18N_PACKS__, read by @local/kybernos-language): each entry
    // carries the French source and the English fallback; the corpus translates
    // the French, and t() serves the result under 'cloud.<key>'. Built once, at
    // factory time, before any settings page can start a translation run.
    try {
      if (typeof window !== 'undefined') {
        const packs = window.__KB_I18N_PACKS__ = window.__KB_I18N_PACKS__ || []
        const keys = {}
        for (const k of Object.keys(DICT.fr)) {
          const fr = DICT.fr[k]
          const en = DICT.en[k]
          if (typeof fr !== 'string' || fr === '') continue
          if (typeof en !== 'string' || en === '') continue
          keys[k] = { fr: fr, en: en }
        }
        packs.push({ id: 'kybernos-cloud', keys: keys })
      }
    } catch (e) { /* publishing must never break the factory */ }

    const CLOUD_CSS = `
/* ── La rangée du bas du menu ────────────────────────────────────────────────
   Elle remplace l'ancien bouton-nuage : connecté, elle montre l'identité
   (avatar d'initiales, nom, pastille de formule, appareil appairé) ; déconnecté,
   elle explique et propose « Se connecter ». Le tout ouvre la même fiche. */
.kbf-root{display:flex;flex-direction:column;gap:6px;width:100%;min-width:0;max-width:100%;position:relative}
/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */
body:not([data-ds-dark-theme]) :is(.kbf-root,.kbfp-menu,.kbfp-sub,.kbf-pop,.kbf-poptitle,.kbl-page,.kbro-root,.kbro-menu,.kbpay){--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}
/* ── Où tourne le travail : un ordinateur cloud de la personne (même allure que le menu « Ce poste ▾ » du plugin E2B) ─────────────── */
.kbro-root{position:relative;display:inline-flex;min-width:0}
.kbro-btn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 9px;border:1px solid transparent;border-radius:999px;background:transparent;color:var(--dsw-alias-label-tertiary,#8a8a93);font:inherit;font-size:12px;cursor:pointer;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kbro-btn:hover{border-color:var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.14));color:var(--dsw-alias-label-primary,#e9e9ee)}
.kbro-btn[data-on='true']{border-color:var(--dsw-alias-brand-primary,#6a4fd8);color:var(--dsw-alias-label-primary,#e9e9ee)}
.kbro-dot{flex:none;width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.8}
.kbro-menu{position:absolute;bottom:calc(100% + 6px);inset-inline-start:0;z-index:62;min-width:210px;max-width:min(320px,86vw);padding:6px;border-radius:12px;background:var(--dsw-alias-bg-layer-2,#191920);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));display:flex;flex-direction:column;gap:2px}
.kbro-opt{display:flex;align-items:center;gap:8px;padding:7px 9px;border:none;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:12.5px;text-align:start;cursor:pointer}
.kbro-opt:hover:not(:disabled){background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.14))}
.kbro-opt[data-on='true']{background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.22))}
.kbro-opt:disabled{opacity:.45;cursor:default}
.kbro-name{display:block;font-weight:600;overflow:hidden;text-overflow:ellipsis}
.kbro-sub{display:block;font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a93);font-weight:400}
.kbro-beta{display:inline-block;margin-inline-start:6px;padding:0 6px;border-radius:999px;font-size:10px;font-weight:600;line-height:16px;vertical-align:1px;color:color-mix(in srgb,var(--dsw-alias-brand-primary,#6a4fd8) 70%,var(--dsw-alias-label-primary,#e9e9ee));background:color-mix(in srgb,var(--dsw-alias-brand-primary,#6a4fd8) 14%,transparent);border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#6a4fd8) 35%,transparent)}
.kbro-menu{box-sizing:border-box;width:min(356px,calc(100vw - 24px));max-width:none;max-height:calc(100dvh - 32px);overflow:auto;overflow-wrap:anywhere;white-space:normal;line-height:1.4;color:var(--dsw-alias-label-primary,inherit);box-shadow:0 6px 26px rgba(0,0,0,.2)}
.kbro-menu>*{flex-shrink:0}
.kbro-head{margin:6px 4px;font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8a8a93)}
.kbro-op{display:flex;align-items:flex-start;gap:8px;padding:7px 9px;border-radius:8px;cursor:pointer;font-size:12.5px}
.kbro-op:hover{background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.14))}
.kbro-op[data-locked='true']{opacity:.45;cursor:default}
.kbro-op input[type='radio']{flex:none;margin:2px 0 0;accent-color:var(--dsw-alias-brand-primary,#6a4fd8)}
.kbro-op>span{min-width:0}
.kbro-ex{margin:6px 0;padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.14));font-size:12px;line-height:1.45}
.kbro-ex b{color:var(--dsw-alias-brand-primary,#6a4fd8)}
.kbro-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 4px;font-size:12.5px}
.kbro-row>span{min-width:0}
.kbro-sw{appearance:none;-webkit-appearance:none;flex:none;width:34px;height:20px;margin:0;border:none;border-radius:99px;background:var(--dsw-alias-border-l2,rgba(127,127,127,.35));position:relative;cursor:pointer}
.kbro-sw:after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:.15s}
.kbro-sw:checked{background:var(--dsw-alias-brand-primary,#6a4fd8)}
.kbro-sw:checked:after{left:16px}
.kbro-sw:disabled{opacity:.45;cursor:default}
.kbro-sel{max-width:160px;padding:3px 6px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));border-radius:8px;background:var(--dsw-alias-bg-layer-2,#191920);color:inherit;font:inherit;font-size:12px}
.kbro-code{display:block;padding:4px 8px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:var(--dsw-alias-label-tertiary,#8a8a93);white-space:pre-wrap}
.kbro-sep{margin:6px 0;border:0;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35))}
.kbro-error{margin:4px 0;padding:6px 9px;border-radius:8px;font-size:12px;color:var(--dsw-alias-state-error-primary,#e5484d);background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#e5484d) 14%,transparent)}
.kbro-root [hidden],.kbro-root.in-seat{display:none!important}
.kbro-goal{align-self:stretch;padding:7px 10px;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#6a4fd8) 45%,transparent);border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#6a4fd8) 12%,transparent);color:var(--dsw-alias-label-primary,#e9e9ee);font:inherit;font-size:12.5px;font-weight:600;cursor:pointer;text-align:center}
.kbro-goal:hover{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#6a4fd8) 20%,transparent)}
/* Le sélecteur d'espace : la rangée du pied montre l'espace ACTIF ; sa page
   (classes kbws-*) porte la liste des espaces puis le réglage de synchronisation.
   ATTENTION : ce bloc vit DANS un template literal — jamais de backtick ici, il
   fermerait la chaîne et la révision ne parserait plus (incident du 24/09). */
/* La rangée workspace (carte + engrenage), au-dessus du menu user conservé. */
.kbf-wsrow{display:flex;align-items:center;gap:4px;width:100%;min-width:0}
/* Les popovers du pied de sidebar (changement d'espace, notifications) : ancrés
   AU-DESSUS de leur rangée — .kbf-wsrow et .kbf-idrow portent le
   position:relative, parce que .kbf-root est en display:contents dans la
   grille du pied (plugin Kybernos). Le rideau transparent ferme au clic dehors. */
.kbf-wsrow,.kbf-idrow{position:relative}
.kbf-idrow{display:flex;align-items:center;gap:2px;width:100%;min-width:0}
.kbf-pop{position:absolute;left:0;bottom:calc(100% + 8px);z-index:61;box-sizing:border-box;width:min(252px,100%);padding:8px;border-radius:13px;background:var(--dsw-alias-bg-layer-2,#191920);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));box-shadow:0 12px 32px rgba(0,0,0,.4);color:var(--dsw-alias-label-primary,#e9e9ee);font-size:13px}
.kbf-poptitle{padding:6px 10px 8px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-tertiary,#8a8a93)}
.kbws-link{display:inline-flex;align-items:center;gap:6px;padding:7px 11px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;text-decoration:none}
.kbws-link:hover{background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.14))}
.kbf-off{display:flex;flex-direction:column;gap:8px;width:100%;min-width:0}
.kbf-maj{display:flex;align-items:center;gap:8px;width:100%;min-width:0;height:34px;padding:0 10px;border:1px solid color-mix(in srgb,#f5a524 40%,var(--dsw-alias-border-l2));border-radius:10px;background:color-mix(in srgb,#f5a524 9%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer;text-align:start}
.kbf-maj:hover{background:color-mix(in srgb,#f5a524 16%,transparent)}
.kbf-maj-dot{flex:none;width:8px;height:8px;border-radius:50%;background:#f5a524}
.kbf-maj-t{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:550}
.kbf-maj-v{flex:none;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;font-size:11.5px}
[class*="collapsed"] .kbf-maj{justify-content:center;width:32px;height:32px;padding:0}
[class*="collapsed"] .kbf-maj-t,[class*="collapsed"] .kbf-maj-v{display:none}
/* Rail replié : l'identité se réduit à l'avatar, l'encart à une pastille. */
.kbc-scrim{position:fixed;inset:0;z-index:9998;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:24px}
.kbc-card{position:relative;z-index:9999;width:100%;max-width:380px;max-height:82vh;overflow:auto;border-radius:14px;padding:18px 18px 16px;background:var(--dsw-alias-bg-layer-2, #191920);color:var(--dsw-alias-label-primary, #e9e9ee);box-shadow:0 18px 48px rgba(0,0,0,.45);font-size:13px;line-height:1.45}
.kbc-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}
.kbc-title{font-weight:700;font-size:14px}
.kbc-x{border:none;background:transparent;color:var(--dsw-alias-label-secondary, #8a8a93);cursor:pointer;font-size:16px;line-height:1;padding:2px 6px;border-radius:6px}
.kbc-x:hover{background:var(--dsw-alias-bg-layer-1, rgba(127,127,127,.14))}
.kbc-body{color:var(--dsw-alias-label-secondary, #8a8a93);margin-bottom:12px}
.kbc-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.kbc-btn-primary,.kbc-btn-ghost{border-radius:9px;padding:8px 12px;font-size:13px;cursor:pointer;border:1px solid transparent}
/* Fond de bouton primaire : PAS la variable --dsw-alias-brand-primary. Dans ce
   theme cet alias est une couleur de TEXTE (composee ~rgb(249,250,251)) : en
   fond, le libelle blanc devenait invisible. Mesure dans le DOM : color
   rgb(255,255,255) sur background rgb(249,250,251) — le CTA Connecter
   Kybernos Cloud etait donc illisible depuis toujours. Bleu fixe (#1f5ae0, contraste 5.8:1 avec le blanc) + blanc. */
.kbc-btn-primary{background:#1f5ae0;color:#fff;font-weight:600;border-color:#1f5ae0}
.kbc-btn-primary:disabled{opacity:.55;cursor:default}
.kbc-btn-ghost{background:transparent;border-color:var(--dsw-alias-label-secondary, #8a8a93);color:var(--dsw-alias-label-primary, #e9e9ee)}
.kbc-btn-ghost:disabled{opacity:.55;cursor:default}
.kbc-code{margin:10px 0 4px;padding:12px;border-radius:10px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:26px;letter-spacing:.24em;font-weight:700;background:var(--dsw-alias-bg-layer-1, rgba(127,127,127,.14))}
.kbc-rows{display:flex;flex-direction:column;gap:1px;margin-top:10px}
.kbc-row{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:7px 0;border-top:1px solid rgba(127,127,127,.18)}
.kbc-row:first-child{border-top:none}
.kbc-k{color:var(--dsw-alias-label-secondary, #8a8a93);flex:0 0 auto}
.kbc-v{text-align:right;word-break:break-word}
.kbc-v-fallback{opacity:.7;font-style:italic}
.kbc-ws{margin-top:8px;display:flex;flex-direction:column;gap:6px}
.kbc-ws-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 10px;border-radius:9px;background:var(--dsw-alias-bg-layer-1, rgba(127,127,127,.12))}
/* Champs de la section Memoire : meme gabarit que les boutons voisins, pour
   que la carte ne se mette pas a avoir trois hauteurs de controle. */
.kbc-input{flex:1;min-width:0;border-radius:9px;padding:7px 10px;font:inherit;font-size:13px;border:1px solid var(--dsw-alias-label-secondary, #8a8a93);background:transparent;color:var(--dsw-alias-label-primary, #e9e9ee)}
.kbc-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary, #4f7cff);outline-offset:1px}
.kbc-input option{color:#111}
.kbc-badge{font-size:11px;padding:1px 7px;border-radius:999px;background:rgba(79,124,255,.18);color:var(--dsw-alias-brand-primary, #4f7cff)}
.kbc-warn{color:#e0a33e}
.kbc-err{color:#e56a6a}
.kbc-note{margin-top:10px;font-size:12px;color:var(--dsw-alias-label-secondary, #8a8a93)}
/* ── Signing in with an e-mailed code: one full page (validated mock-up v6). The column is centred while it fits and scrolls from the top when it does not.
   It is a dialog, and the phone layer narrows every dialog: this one stays the whole screen. */
.kbsi{position:fixed;inset:0;width:100%!important;max-width:none!important;max-height:none!important;margin:0!important;border-radius:0!important;z-index:2147482000;display:flex;flex-direction:column;align-items:center;overflow:auto;box-sizing:border-box;padding:calc(64px + var(--kb-sat, env(safe-area-inset-top, 0px))) 24px calc(24px + var(--kb-sab, env(safe-area-inset-bottom, 0px)));background:var(--dsw-alias-bg-layer-1, #1b1b19);color:var(--dsw-alias-label-primary, #f2f1ea);font-size:15px;line-height:1.5;text-align:center}
.kbsi *{box-sizing:border-box}
.kbsi:focus{outline:none}
/* Opened by the first run, which covers the whole app: above it. */
.kbsi.kbsi-over{z-index:2147483100}
.kbsi-col{width:100%;max-width:380px;margin:auto 0;display:flex;flex-direction:column;gap:12px}
.kbsi h2{margin:0;padding:0;font-size:28px;font-weight:700;line-height:1.2;letter-spacing:-.01em}
.kbsi p{margin:0;padding:0;text-indent:0}
.kbsi .kbsi-sub{margin-bottom:8px;color:var(--dsw-alias-label-secondary, #c4c2b9)}
.kbsi-sub b{color:var(--dsw-alias-label-primary, #f2f1ea);overflow-wrap:anywhere}
.kbsi-x{position:absolute;top:calc(14px + var(--kb-sat, env(safe-area-inset-top, 0px)));left:16px;width:44px;height:44px;border:0;border-radius:12px;background:transparent;color:inherit;font:inherit;font-size:20px;cursor:pointer}
.kbsi-x:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.14))}
.kbsi-sso{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:50px;padding:0 14px;border:1px solid #dadce0;border-radius:12px;background:#fff;color:#1f1f1f;font:inherit;font-size:16px;font-weight:600;cursor:pointer}
.kbsi-sso svg{flex:none}
.kbsi-sso:disabled{opacity:.5;cursor:default}
.kbsi-soon{border-radius:99px;background:#1f1f1f;color:#fff;font-size:11.5px;font-weight:700;padding:2px 8px}
.kbsi-or{display:flex;align-items:center;gap:12px;color:var(--dsw-alias-label-tertiary, #9f9d95);font-size:13px}
.kbsi-or::before,.kbsi-or::after{content:"";flex:1;height:1px;background:var(--dsw-alias-border-l2, #3a3a35)}
.kbsi-form{display:flex;flex-direction:column;gap:12px;margin:0}
.kbsi-mail{width:100%;height:50px;border:1.5px solid var(--dsw-alias-border-l3, #55554e);border-radius:12px;background:var(--dsw-alias-bg-layer-2, #252523);color:inherit;font:inherit;font-size:16px;padding:0 14px;text-align:start}
.kbsi-go{width:100%;min-height:50px;border:0;border-radius:12px;background:#d92d20;color:#fff;font:inherit;font-size:16px;font-weight:700;cursor:pointer}
.kbsi-go:disabled{opacity:.6;cursor:default}
.kbsi .kbsi-hint{font-size:13px;color:var(--dsw-alias-label-secondary, #b9b7ae)}
.kbsi .kbsi-terms{margin-top:2px;font-size:12.5px;color:var(--dsw-alias-label-tertiary, #9f9d95)}
.kbsi-doc{color:inherit;text-decoration:underline}
.kbsi .kbsi-err{font-size:14.5px;color:var(--dsw-alias-state-error-primary, #ff9d94)}
.kbsi .kbsi-note{font-size:14px;color:var(--dsw-alias-label-secondary, #b9b7ae)}
.kbsi-links{display:flex;justify-content:center;flex-wrap:wrap;gap:4px 22px}
.kbsi-a{min-height:44px;padding:0 4px;border:0;background:transparent;color:#1d4ed8;font:inherit;font-size:14.5px;cursor:pointer}
body[data-ds-dark-theme] .kbsi-a{color:#8fb4ff}
.kbsi-a:disabled,body[data-ds-dark-theme] .kbsi-a:disabled{color:var(--dsw-alias-label-tertiary, #8a887f);cursor:default}
.kbsi-digits{position:relative;display:flex;gap:8px;margin:6px 0;direction:ltr}
.kbsi-code{position:absolute;inset:0;z-index:1;width:100%;height:100%;opacity:0;border:0;padding:0;font-size:16px;cursor:text}
.kbsi-digits i{flex:1;min-width:0;height:60px;display:flex;align-items:center;justify-content:center;border:1px solid var(--dsw-alias-border-l3, #45453f);border-radius:12px;background:var(--dsw-alias-bg-layer-2, #252523);font-style:normal;font-size:24px;font-weight:700}
.kbsi-code:focus~i.kbsi-cur{border:2px solid #3b82f6}
.kbsi-digits.kbsi-bad .kbsi-code~i{border:2px solid var(--dsw-alias-state-error-primary, #ff7466)}
.kbsi a:focus-visible,.kbsi button:focus-visible,.kbsi .kbsi-mail:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
.kbmysub{position:fixed;inset:0;width:100%!important;max-width:none!important;max-height:none!important;margin:0!important;border-radius:0!important;z-index:2147481000;overflow:auto;box-sizing:border-box;padding:calc(28px + var(--kb-sat, env(safe-area-inset-top, 0px))) 24px calc(24px + var(--kb-sab, env(safe-area-inset-bottom, 0px)));background:var(--dsw-alias-bg-layer-1, #1b1b19);color:var(--dsw-alias-label-primary, #f2f1ea);font-size:15px;line-height:1.5;text-align:start}
.kbmysub *{box-sizing:border-box}
.kbmysub:focus{outline:none}
.kbmysub-page{width:100%;max-width:832px;margin:0 auto;display:flex;flex-direction:column;gap:14px}
.kbmysub h2{margin:0;padding:0 52px 0 0;font-size:28px;font-weight:700;line-height:1.3;letter-spacing:-.01em}
.kbmysub h3{margin:0;padding:0;font-size:20px;font-weight:700;line-height:1.4}
.kbmysub p{margin:0;padding:0;text-indent:0}
.kbmysub-x{position:fixed;top:calc(18px + var(--kb-sat, env(safe-area-inset-top, 0px)));right:16px;width:44px;height:44px;border:0;border-radius:12px;background:var(--dsw-alias-bg-layer-1, #1b1b19);color:inherit;font:inherit;font-size:20px;cursor:pointer}
.kbmysub-x:hover{background-image:linear-gradient(var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.14)),var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.14)))}
.kbmysub-cols{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:16px;align-items:start}
.kbmysub-col{display:flex;flex-direction:column;gap:14px;min-width:0}
.kbmysub-card,.kbmysub-ask{border:1px solid var(--dsw-alias-border-l2, #3a3a35);border-radius:12px;background:var(--dsw-alias-bg-layer-2, #252523);padding:18px}
.kbmysub .kbmysub-muted{font-size:14px;color:var(--dsw-alias-label-secondary, #b9b7ae);overflow-wrap:anywhere}
.kbmysub .kbmysub-strong{font-weight:700}
.kbmysub .kbmysub-err{font-size:14.5px;color:var(--dsw-alias-state-error-primary, #ff9d94)}
.kbmysub-a{color:inherit;text-decoration:underline}
.kbmysub-acts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:14px}
.kbmysub-btn{flex:none;min-height:44px;padding:0 16px;border:1px solid var(--dsw-alias-border-l3, #55554e);border-radius:10px;background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer}
.kbmysub-btn[data-tone="main"]{border-color:#d92d20;background:#d92d20;color:#fff;font-weight:700}
.kbmysub-btn[data-tone="line"]{border-color:#d92d20;color:var(--dsw-alias-state-error-primary, #ff9d94)}
.kbmysub-btn:disabled{opacity:.6;cursor:default}
.kbmysub-banner{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;border:1px solid;border-radius:12px;padding:16px 18px}
.kbmysub-banner[data-kind="stopping"]{border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary, #e0a33e) 45%, transparent);background:color-mix(in srgb, var(--dsw-alias-state-warn-primary, #e0a33e) 12%, transparent)}
.kbmysub-banner[data-kind="trial"]{border-color:color-mix(in srgb, var(--dsw-alias-state-info-primary, #3b82f6) 45%, transparent);background:color-mix(in srgb, var(--dsw-alias-state-info-primary, #3b82f6) 10%, transparent)}
.kbmysub-banner[data-kind="refused"]{border-color:color-mix(in srgb, #d92d20 60%, transparent);background:color-mix(in srgb, #d92d20 14%, transparent)}
.kbmysub-use{margin-top:12px;display:flex;flex-direction:column;gap:5px}
.kbmysub-usehead{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:2px 12px}
.kbmysub-bar{height:9px;border-radius:99px;overflow:hidden;background:var(--dsw-alias-bg-layer-3, #3a3a35)}
.kbmysub-bar i{display:block;height:100%;border-radius:99px;background:var(--dsw-alias-state-success-primary, #8fd19e)}
.kbmysub-use[data-level="wait"] .kbmysub-bar i{background:var(--dsw-alias-state-warn-primary, #e0a33e)}
.kbmysub-use[data-level="full"] .kbmysub-bar i{background:var(--dsw-alias-state-error-primary, #ff7466)}
.kbmysub-rows{padding-top:6px;padding-bottom:6px}
.kbmysub-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0}
.kbmysub-row+.kbmysub-row{border-top:1px solid var(--dsw-alias-border-l2, #3a3a35)}
.kbmysub-row>div{min-width:0}
.kbmysub-link{align-self:center;min-height:44px;padding:0 8px;border:0;background:transparent;color:var(--dsw-alias-label-secondary, #b9b7ae);font:inherit;font-size:14px;text-decoration:underline;cursor:pointer}
.kbmysub-veil{position:fixed;inset:0;z-index:1;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(0,0,0,.45)}
.kbmysub-ask{width:100%;max-width:440px;max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:22px}
.kbmysub-ask ul{margin:0;padding:0 0 0 18px;font-size:14px;display:flex;flex-direction:column;gap:4px}
.kbmysub a:focus-visible,.kbmysub button:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
@media (max-width:760px){.kbmysub{padding-left:16px;padding-right:16px}.kbmysub h2{font-size:24px}.kbmysub-cols{grid-template-columns:minmax(0,1fr)}.kbmysub-card,.kbmysub-banner{padding-left:15px;padding-right:15px}.kbmysub-acts .kbmysub-btn{padding:0 8px}}
@media (max-width:520px){.kbsi{padding-left:18px;padding-right:18px;padding-top:calc(70px + var(--kb-sat, env(safe-area-inset-top, 0px)))}.kbsi-col{margin:0}.kbsi h2{font-size:24px}}
/* ── Refonte du pied (30/09, maquette « Menu ouvert ») ──────────────────────
    Une SEULE carte au bas du menu : tuile d'initiales, nom de l'espace,
    « qui · formule », puis téléphone et cloche. Le clic ouvre le MENU unifié
    (espace, formule, compte, parrainage, apparence, réglages, déconnexion).
    Pas de backtick dans ce bloc : il vit dans un template literal. */
/* Jetons natifs DSH uniquement (30/09 soir) : aucun repli hex — la carte et
   son menu suivent le thème du shell, clair comme sombre, au lieu des
   couleurs de la maquette. */
/* (01/10, retour utilisateur) Plus de trait au-dessus du bouton profil : le
   contour de la carte devient transparent (géométrie conservée, ligne
   disparue). */
.kbfp-card{position:relative;display:flex;align-items:center;gap:2px;width:100%;min-width:0;box-sizing:border-box;padding:.55em .6em .55em .75em;border:1px solid transparent;border-radius:1.05em;font-size:var(--dsh-content-font-size,13px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}
.kbfp-cardmain{flex:1 1 auto;display:flex;align-items:center;gap:.75em;min-width:0;padding:0;border:none;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:8px}
.kbfp-tile{flex:none;width:2.5em;height:2.5em;border-radius:.75em;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base));font-family:ui-monospace,monospace;font-weight:700;font-size:.95em}
.kbfp-cardtxt{flex:1 1 auto;min-width:0;margin-inline-start:2px}
/* The phone's account row (who, then the plan and how much of it is used): the phone's style sheet draws it in place of the card's own lines; nowhere else. */
.kbfp-phone{display:none}
/* The account menu inside the phone app (mock-up of 2026-11-26): the plan card with the share used, then one list of rows as large as the drawer's, and the two settings drawn as
   rows of choices. No rule between the blocks, no « create » or « join » a team there. The rows beat the touch layer's sizes by one more class. */
.kbfp-psw{display:flex;align-items:center;flex-wrap:wrap;column-gap:12px;min-height:48px;padding:4px 6px 4px 16px;box-sizing:border-box}
.kbfp-psw-lab{flex:0 0 96px;color:var(--dsw-alias-label-tertiary);font-size:var(--kbmob-t-sub,14px)}
.kbfp-pfail{margin:0;padding:0 16px 4px;color:var(--dsw-alias-state-error-primary,#ff9d94);font-size:var(--kbmob-t-min,13px)}
.kbfp-pseg{flex:1 1 224px;min-width:0;display:flex;gap:3px;padding:3px;box-sizing:border-box;border-radius:26px;corner-shape:round;background:var(--dsw-alias-bg-layer-3)}
.kbfp-pseg button{flex:1 1 0;min-width:0;min-height:44px;padding:0 4px;border:0;border-radius:22px;corner-shape:round;background:transparent;color:inherit;font:inherit;font-size:var(--kbmob-t-min,13px);cursor:pointer}
.kbfp-pseg button[aria-pressed="true"]{background:color-mix(in srgb,var(--dsw-alias-label-primary,#888) 14%,var(--dsw-alias-bg-layer-1,transparent));font-weight:600}
.kbfp-pseg button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,rgb(76,110,245));outline-offset:-2px}
/* Four choices (a trade theme is worn): two per line, so that a long name stays whole. */
.kbfp-pseg[data-many]{flex-basis:100%;flex-wrap:wrap}
.kbfp-pseg[data-many] button{flex:1 1 45%}
html.kb-app .kbfp-menu .kbfp-msep,html.kb-app :is(.kbfp-menu,.kbfp-sub) :is([data-kb="space-create"],[data-kb="space-join"]),
html.kb-app .kbfp-menu :is([data-kb="menu-space-settings"],[data-kb="menu-website"],[data-kb="menu-signup"],[data-kb="menu-plans"],[data-kb="menu-plan-manage"],[data-kb="menu-subscription"]),
html.kb-app:not([data-kbmob-caps~="plans"]) .kbfp-menu :is([data-kb="menu-upgrade"],[data-kb="menu-plan-cta"],[data-kb="menu-plan-credits"]),
html.kb-app .kbfp-menu [data-kb="menu-upgrade"] > .kbfp-mext{display:none!important}
html.kb-app .kbfp-menu [data-kb="menu-referral"] > svg{color:inherit}
html.kb-app .kbfp-menu .kbfp-mitems:empty{display:none}
/* The same large rows in the Assistant display on a narrow web page (the phone app has its own rules below). */
@media (max-width:700px),(max-height:500px) and (pointer:coarse){
html[data-kb-mode="simple"] .kbfp-menu.kbfp-menu .kbfp-mitem{min-height:48px!important;gap:14px!important;padding-inline:16px!important;border-radius:14px;font-size:var(--kbmob-t-row,16px)!important}
html[data-kb-mode="simple"] .kbfp-menu.kbfp-menu .kbfp-mitem > svg{width:20px!important;height:20px!important;flex:none}
html[data-kb-mode="simple"] .kbfp-menu.kbfp-menu .kbfp-mitem .kbfp-mlab{font-size:inherit}
html[data-kb-mode="simple"] .kbfp-menu.kbfp-menu .kbfp-mtail{font-size:var(--kbmob-t-sub,14px)}
}
html.kb-app .kbfp-menu.kbfp-menu .kbfp-mitem[role="menuitem"]{min-height:48px!important;gap:14px!important;padding-inline:16px!important;border-radius:14px;font-size:var(--kbmob-t-row,16px)!important}
html.kb-app .kbfp-menu.kbfp-menu .kbfp-mitem[role="menuitem"] > svg{width:20px!important;height:20px!important;flex:none}
html.kb-app .kbfp-menu.kbfp-menu .kbfp-mitem .kbfp-mlab{font-size:inherit}
html.kb-app .kbfp-menu .kbfp-mtail{font-size:var(--kbmob-t-min,13px)}
html.kb-app .kbfp-menu .kbfp-mplan{margin:0 0 4px;padding:12px 16px;border-radius:14px}
/* the card pads its rows already: its « Usage limits » row sat 16 px right of every other row (seen on a phone) */
html.kb-app .kbfp-menu.kbfp-menu .kbfp-mplan .kbfp-mitem[role="menuitem"]{padding-inline:0!important}
html.kb-app .kbfp-menu .kbfp-mplanline{flex-wrap:wrap;gap:8px 10px}
html.kb-app .kbfp-menu .kbfp-mplanname{font-size:var(--kbmob-t-row,16px)}
.kbfp-pused{margin-inline-start:auto;font-size:var(--kbmob-t-sub,14px);font-variant-numeric:tabular-nums}
.kbfp-pbar{display:flex;margin-top:10px}
html.kb-app .kbfp-menu .kbfp-pbar .kbfp-usebar{height:6px;border-radius:3px}
html.kb-app .kbfp-menu .kbfp-mcta{min-height:44px;font-size:var(--kbmob-t-min,13px)}
html.kb-app .kbfp-menu .kbfp-mwin{font-size:var(--kbmob-t-min,13px)}
html.kb-app .kbfp-menu .kbfp-mwin small{font-size:var(--kbmob-t-min,13px)}
.kbfp-cardname{display:block;font-size:1em;font-weight:600;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbfp-cardsub{display:block;font-size:.9em;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* The allowance meter under the plan line: a thin bar and the percent used (never tokens or money); amber from 75 %, red when used up. */
.kbfp-use{display:flex;align-items:center;gap:.45em;margin-top:.25em;min-width:0}
.kbfp-usebar{flex:1 1 auto;min-width:24px;height:4px;border-radius:2px;background:var(--dsw-alias-border-l2);overflow:hidden}
.kbfp-usefill{display:block;height:100%;border-radius:2px;background:var(--dsw-alias-label-secondary)}
.kbfp-usepct{flex:none;min-width:2.3em;text-align:right;font-size:.85em;line-height:1;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary)}
.kbfp-use[data-level="near"] .kbfp-usefill{background:var(--dsw-alias-state-warn-primary)}
.kbfp-use[data-level="full"] .kbfp-usefill{background:var(--dsw-alias-state-error-primary)}
.kbfp-use[data-level="full"] .kbfp-usepct{color:var(--dsw-alias-state-error-primary)}
.kbfp-ico{flex:none;width:36px;height:36px;padding:0;border:none;border-radius:10px;background:transparent;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;justify-content:center;cursor:pointer}
.kbfp-ico:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.kbfp-bellwrap{display:flex}
.kbfp-ico{position:relative}
.kbfp-belldot{position:absolute;top:7px;inset-inline-end:8px;width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-brand-primary)}
.kbfp-belltitle{display:flex;align-items:center;justify-content:space-between;gap:8px}
.kbfp-noteclear{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:12px;font-weight:400;cursor:pointer;padding:0}
.kbfp-noteclear:hover{color:var(--dsw-alias-label-primary)}
.kbfp-notes{list-style:none;margin:0;padding:0 10px 8px;display:flex;flex-direction:column;gap:10px;max-height:min(50vh,320px);overflow:auto}
.kbfp-note{display:flex;flex-direction:column;gap:4px;padding-top:8px;border-top:1px solid var(--dsw-alias-border-l1)}
.kbfp-note:first-child{border-top:0;padding-top:0}
.kbfp-note-t{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kbfp-note[data-kind="error"] .kbfp-note-t{color:var(--dsw-alias-state-error-primary)}
.kbfp-note-b{font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}
.kbfp-note-r{display:flex;align-items:center;gap:8px;margin-top:2px}
.kbfp-note-act{appearance:none;font:inherit;font-size:12px;padding:3px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}
.kbfp-note-act:hover{border-color:var(--dsw-alias-border-l4)}
.kbfp-note-x{appearance:none;margin-inline-start:auto;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);font-size:16px;line-height:1;cursor:pointer;padding:0 2px}
.kbfp-note-x:hover{color:var(--dsw-alias-label-primary)}
/* The bell popover matches the CARD WIDTH (like the menu): the containing
   block is .kbfp-card (the bell wrap is no longer positioned).
   Anchored to the button with a fixed width of 248 px, it overflowed the left
   edge of the window whenever the sidebar is narrow (04/10) and its empty text
   overflowed the frame for lack of inner padding. */
.kbfp-bellpop{left:0;right:0;width:auto;box-sizing:border-box;max-width:100%}
.kbfp-bellpop .kbc-note{margin:0;padding:2px 10px 8px;overflow-wrap:anywhere}
/* Le menu : ancré au-dessus de la carte, gabarit de la maquette (276 px,
   rayon 16, ombre portée haute). Il défile en place si la fenêtre est basse. */
/* Largeur BORNÉE à la colonne du pied (30/09 soir) : un menu de 276 px posé
   dans une sidebar de 256 px était rogné de 20 px à droite — troncature des
   libellés. Il épouse donc la largeur de la carte (left/right 0). */
.kbfp-menu{position:absolute;left:0;right:0;bottom:calc(100% + 10px);z-index:62;width:auto;max-height:calc(100vh - 130px);overflow-y:auto;box-sizing:border-box;padding:6px;border-radius:16px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-panel);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.3;animation:kbfp-menu-in .14s ease-out}
/* Le sous-panneau « Changer d'espace » : À CÔTÉ du menu, à droite (gabarit
   maquette) — le menu principal reste ouvert pendant le choix. Il vit en
   PORTAIL fixed sur <body> : la colonne de sidebar défile et ROGNE tout
   enfant absolu qui déborde (mesuré 30/09 soir : 25 px visibles sur 248).
   Les coordonnées sont posées à l'ouverture, depuis le rect du menu. Pas
   de barre de défilement : hauteur naturelle. */
.kbfp-sub{position:fixed;width:248px;box-sizing:border-box;padding:6px;border-radius:16px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);box-shadow:var(--dsw-elevation-panel);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.3;animation:kbfp-menu-in .14s ease-out;z-index:63}
.kbfp-menu-off{position:fixed;right:auto;bottom:auto;z-index:70}
.kbfp-sub.kbfp-lang{z-index:71;overflow-y:auto}
.kbfp-mmore{flex:none;margin-inline-start:-4px;color:var(--dsw-alias-label-tertiary)}
html[dir="rtl"] .kbfp-mmore{transform:scaleX(-1)}
@media (max-width:700px),(max-height:500px) and (pointer:coarse){.kbfp-mmore{display:none}}
/* The row's chevron (the profile row and the signed-out button share it): it goes with the text in the collapsed rail. */
/* The « switch team » arrows are a hint, not a control to look at: small, thin, and half-faded until the card is pointed at. */
.kbfp-chev{flex:none;display:flex;align-items:center;margin-inline-start:6px;color:var(--dsw-alias-label-tertiary);opacity:.65}
.kbfp-cardmain:hover .kbfp-chev{color:var(--dsw-alias-label-secondary);opacity:1}
.kbfp-tight2 .kbfp-chev,[class*="collapsed"] .kbfp-chev{display:none}
/* A line above the footer for what could not be done (a page that did not open): it goes by itself. */
.kbfp-flashact{display:block;margin:4px 0 0;padding:2px 0;border:0;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;text-decoration:underline;cursor:pointer}
.kbfp-flash{box-sizing:border-box;width:100%;margin:0 0 6px;padding:8px 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.4}
[class*="collapsed"] .kbfp-flash{display:none}
/* ── Offers, payment and top-up: one full page (validated mock-up v6, screens 8, 9, m2, m3, g3 and m4). The levels side by side; on a narrow screen one under the
   other, and the Free card becomes one line. It is a dialog, and the phone layer narrows every dialog: this one stays the whole screen. */
.kbpay{position:fixed;inset:0;width:100%!important;max-width:none!important;max-height:none!important;margin:0!important;border-radius:0!important;z-index:2147481500;display:flex;flex-direction:column;align-items:center;overflow:auto;box-sizing:border-box;padding:calc(22px + var(--kb-sat, env(safe-area-inset-top, 0px))) 24px calc(24px + var(--kb-sab, env(safe-area-inset-bottom, 0px)));background:var(--dsw-alias-bg-layer-1, #1b1b19);color:var(--dsw-alias-label-primary, #f2f1ea);font-size:15px;line-height:1.5;text-align:center}
.kbpay *{box-sizing:border-box}
/* Red words on the page: the error colour pulled towards the text colour, so they read on a dark page and on a light one. */
.kbpay{--kbpay-ink:color-mix(in srgb, var(--dsw-alias-state-error-primary, #d92d20) 64%, var(--dsw-alias-label-primary, #f2f1ea))}
.kbpay:focus{outline:none}
.kbpay h2{margin:0;padding:0;font-size:28px;font-weight:700;line-height:1.25;letter-spacing:-.01em}
.kbpay h3{margin:0;padding:0;font-size:20px;font-weight:700;line-height:1.3}
.kbpay p{margin:0;padding:0;text-indent:0}
.kbpay-page{flex:none;width:100%;max-width:932px;margin:auto 0;display:flex;flex-direction:column;align-items:center;gap:14px}
.kbpay-page[data-column="true"]{max-width:420px;gap:12px;padding-top:44px}
.kbpay .kbpay-muted{font-size:14px;color:var(--dsw-alias-label-secondary, #b9b7ae);overflow-wrap:anywhere}
.kbpay .kbpay-strong{font-weight:700}
.kbpay .kbpay-small{font-size:12.5px;color:var(--dsw-alias-label-tertiary, #9f9d95)}
.kbpay .kbpay-err{font-size:14px;color:var(--kbpay-ink)}
.kbpay-x{position:fixed;top:calc(14px + var(--kb-sat, env(safe-area-inset-top, 0px)));inset-inline-end:16px;z-index:1;width:44px;height:44px;border:0;border-radius:12px;background:var(--dsw-alias-bg-layer-1, #1b1b19);color:inherit;font:inherit;font-size:20px;cursor:pointer}
.kbpay-x:hover{background-image:linear-gradient(var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.14)),var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.14)))}
.kbpay-back,.kbpay[data-screen="wait"] .kbpay-x{inset-inline-end:auto;inset-inline-start:16px}
[dir="rtl"] .kbpay-back span{display:inline-block;transform:scaleX(-1)}
.kbpay-btn{display:flex;align-items:center;justify-content:center;flex:none;width:100%;min-height:48px;padding:8px 16px;border:1px solid var(--dsw-alias-border-l3, #55554e);border-radius:10px;background:transparent;color:inherit;font:inherit;font-weight:700;line-height:1.35;text-align:center;text-decoration:none;cursor:pointer}
.kbpay-btn[data-tone="main"]{border-color:#d92d20;background:#d92d20;color:#fff}
.kbpay-btn[data-tone="line"]{border:2px solid #d92d20;color:var(--kbpay-ink)}
.kbpay-btn:disabled{opacity:.6;cursor:default}
.kbpay-a{min-height:44px;padding:0 4px;border:0;background:transparent;color:#1d4ed8;font:inherit;font-size:14.5px;cursor:pointer}
body[data-ds-dark-theme] .kbpay-a{color:#8fb4ff}
.kbpay-a:disabled,body[data-ds-dark-theme] .kbpay-a:disabled{color:var(--dsw-alias-label-tertiary, #8a887f);cursor:default}
.kbpay-seg{display:inline-flex;gap:4px;padding:3px;border-radius:14px;background:var(--dsw-alias-bg-layer-3, #2c2c29)}
.kbpay-seg button{display:flex;align-items:center;justify-content:center;gap:10px;min-height:40px;padding:0 20px;border:0;border-radius:11px;background:transparent;color:var(--dsw-alias-label-secondary, #b9b7ae);font:inherit;font-size:14px;cursor:pointer}
.kbpay-seg button[aria-pressed="true"]{background:var(--dsw-alias-label-primary, #f2f1ea);color:var(--dsw-alias-bg-layer-1, #1b1b19);font-weight:700}
.kbpay-save{padding:0 8px;border-radius:99px;corner-shape:round;background:color-mix(in srgb, var(--dsw-alias-state-success-primary, #8fd19e) 55%, #000);color:#fff;font-size:12.5px;font-weight:700;unicode-bidi:plaintext}
.kbpay-note{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 14px;width:100%;max-width:640px;padding:10px 14px;border:1px solid var(--dsw-alias-border-l2, #3a3a35);border-radius:12px;background:var(--dsw-alias-bg-layer-2, #252523);font-size:14px}
.kbpay-note[data-bad="true"]{border-color:color-mix(in srgb, #d92d20 60%, transparent);background:color-mix(in srgb, #d92d20 14%, transparent)}
.kbpay-box{align-self:stretch;display:flex;flex-direction:column;gap:6px;padding:14px 18px;border:1px solid var(--dsw-alias-border-l2, #3a3a35);border-radius:12px}
.kbpay-page[data-column="false"]>.kbpay-box{align-self:center;width:100%;max-width:480px}
.kbpay .kbpay-box .kbpay-strong{font-size:17px}
.kbpay-acts{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:8px}
.kbpay-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;width:100%;text-align:start}
.kbpay-cards[data-count="1"]{grid-template-columns:minmax(0,1fr);max-width:340px}
.kbpay-cards[data-count="2"]{grid-template-columns:repeat(2,minmax(0,1fr));max-width:640px}
/* Free, Plus, Pro and Max (2026-12-10): four in a row on a wide window, two by two below it, one column on a phone (the rule further down). */
.kbpay-page:has(.kbpay-cards[data-count="4"]){max-width:1240px}
.kbpay-cards[data-count="4"]{grid-template-columns:repeat(4,minmax(0,1fr))}
@media (max-width:1180px){.kbpay-cards[data-count="4"]{grid-template-columns:repeat(2,minmax(0,1fr));max-width:700px}}
.kbpay-card{display:flex;flex-direction:column;gap:12px;min-width:0;padding:20px;border:2px solid var(--dsw-alias-border-l2, #3a3a35);border-radius:14px;background:var(--dsw-alias-bg-layer-2, #252523)}
.kbpay-card[data-first="true"]{border-color:#d92d20;background:color-mix(in srgb, #d92d20 9%, var(--dsw-alias-bg-layer-2, #252523))}
.kbpay .kbpay-card .kbpay-muted{font-size:13px}
.kbpay-price{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 4px}
.kbpay-price b{font-size:32px;font-weight:700;line-height:1.35;letter-spacing:-.01em}
.kbpay-charged{min-height:1.5em}
.kbpay-nobtn{min-height:48px}
.kbpay-card ul{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:9px;font-size:14px;line-height:1.35}
.kbpay-card li{position:relative;margin:0;padding-inline-start:24px;overflow-wrap:anywhere}
.kbpay-card li::before{content:"✓";position:absolute;inset-inline-start:0;top:0;color:var(--kbpay-ink);font-weight:700}
.kbpay-card li span{display:block}
.kbpay-card li[data-main] span{font-weight:700}
.kbpay-card li small{display:block;font-size:12.5px;color:var(--dsw-alias-label-secondary, #b9b7ae)}
/* A sentence not translated yet keeps its own direction on a right-to-left page, so « / month » or « 30 days » is not turned round. */
.kbpay-card li span,.kbpay-card li small,.kbpay-price span{unicode-bidi:plaintext}
[dir="rtl"] .kbpay-card li span,[dir="rtl"] .kbpay-card li small{text-align:right}
.kbpay-freeline{display:none}
.kbpay-more{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:12px 20px;border:1px solid var(--dsw-alias-border-l2, #3a3a35);border-radius:12px;text-align:start}
.kbpay .kbpay-more h3{font-size:15px}
.kbpay .kbpay-more .kbpay-muted{font-size:12.5px}
.kbpay-chips{display:flex;flex-wrap:wrap;gap:8px}
.kbpay-sizes{display:flex;flex-wrap:wrap;gap:6px}
.kbpay-sizes .kbpay-chip{min-height:34px;min-width:0;font-size:13px}
.kbpay-chip{min-width:52px;min-height:42px;padding:0 12px;border:1px solid var(--dsw-alias-border-l3, #55554e);border-radius:10px;background:transparent;color:inherit;font:inherit;font-size:14px;cursor:pointer}
.kbpay-chip[aria-pressed="true"]{border:2px solid #d92d20;color:var(--kbpay-ink);font-weight:700}
.kbpay-chip:disabled{opacity:.6;cursor:default}
.kbpay-more .kbpay-btn{width:auto;min-height:42px;padding:0 20px}
.kbpay-foot{display:flex;flex-direction:column;align-items:center;gap:2px}
.kbpay .kbpay-foot .kbpay-muted{font-size:12.5px;color:var(--dsw-alias-label-tertiary, #9f9d95)}
.kbpay .kbpay-foot .kbpay-a{min-height:32px;color:inherit;font-size:12.5px;text-decoration:underline}
.kbpay-form{align-self:stretch;display:flex;flex-direction:column;gap:12px;margin:6px 0 0}
.kbpay-form .kbpay-chip{flex:1 1 0;min-height:48px;font-size:15px}
.kbpay-input{width:100%;height:50px;padding:0 14px;border:1px solid var(--dsw-alias-border-l3, #55554e);border-radius:12px;background:var(--dsw-alias-bg-layer-2, #252523);color:inherit;font:inherit;font-size:16px;text-align:start}
.kbpay-input[aria-invalid="true"]{border:2px solid var(--dsw-alias-state-error-primary, #ff7466)}
.kbpay-links{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 26px}
.kbpay-rows{margin:0;padding:6px 18px;gap:0;background:var(--dsw-alias-bg-layer-2, #252523);text-align:start}
.kbpay-rows>div{display:flex;justify-content:space-between;gap:12px;padding:9px 0}
.kbpay-rows>div+div{border-top:1px solid var(--dsw-alias-border-l2, #3a3a35)}
.kbpay-rows dt{margin:0;font-size:14px;color:var(--dsw-alias-label-secondary, #b9b7ae)}
.kbpay-rows dd{margin:0;font-size:14px;font-weight:700;text-align:end}
.kbpay-spin{width:66px;height:66px;border:5px solid var(--dsw-alias-border-l3, #45453f);border-top-color:var(--dsw-alias-state-warn-primary, #e0a33e);border-radius:50%;corner-shape:round;animation:kbpay-turn 1.1s linear infinite}
.kbpay-tick{display:flex;align-items:center;justify-content:center;width:66px;height:66px;border-radius:50%;corner-shape:round;background:color-mix(in srgb, var(--dsw-alias-state-success-primary, #8fd19e) 55%, #000);color:#fff;font-size:32px;font-weight:700}
/* The question of a change of plan, over the offers. */
.kbpay-veil{position:fixed;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(0,0,0,.6)}
.kbpay-ask{width:100%;max-width:440px;max-height:100%;overflow:auto;display:flex;flex-direction:column;gap:12px;padding:22px;border:1px solid var(--dsw-alias-border-l2, #3a3a35);border-radius:12px;background:var(--dsw-alias-bg-base, #262624);text-align:start}
.kbpay-ask:focus{outline:none}
.kbpay-ask .kbpay-rows{background:transparent}
.kbpay-ask .kbpay-askerr{overflow-wrap:anywhere}
.kbpay-ask .kbpay-code{display:flex;gap:8px;align-items:center}
.kbpay-ask .kbpay-code .kbpay-input{height:42px;flex:1;min-width:0}
/* « Apply » sizes to its word beside the field: a full-width button squeezed the field to 30 px and ran off a 375 px sheet (recette Z.1). */
.kbpay-ask .kbpay-code .kbpay-btn{width:auto;min-height:42px;flex:0 0 auto}
@keyframes kbpay-turn{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){.kbpay-spin{animation:none}}
.kbpay a:focus-visible,.kbpay button:focus-visible,.kbpay input:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
@media (max-width:760px){
.kbpay{padding-top:calc(14px + var(--kb-sat, env(safe-area-inset-top, 0px)));padding-left:16px;padding-right:16px}
.kbpay h2{font-size:24px}
.kbpay-x{position:absolute}
.kbpay-page[data-column="false"]>h2{align-self:stretch;min-height:44px;padding-inline-end:52px;text-align:start}
.kbpay-seg{align-self:stretch}
.kbpay-seg button{flex:1 1 0;min-height:44px;padding:0 8px}
.kbpay-cards,.kbpay-cards[data-count]{grid-template-columns:minmax(0,1fr);max-width:480px;gap:12px}
.kbpay-card{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px 12px;padding:16px}
.kbpay-sizes{grid-column:1/-1;flex-wrap:nowrap}
.kbpay-sizes .kbpay-chip{flex:1 1 0}
.kbpay-card>.kbpay-btn,.kbpay-card>ul{grid-column:1/-1}
.kbpay-card>div:nth-child(2){text-align:end}
.kbpay-card .kbpay-price{justify-content:flex-end}
.kbpay-nobtn{display:none}
.kbpay-card[data-free="true"]{display:none}
.kbpay-freeline{display:flex;flex-direction:column;align-items:center}
.kbpay-more{flex-direction:column;align-items:stretch;max-width:480px;padding-left:16px;padding-right:16px}
.kbpay-more .kbpay-chips>*{flex:1 1 auto}
}
@keyframes kbfp-menu-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion: reduce){.kbfp-menu{animation:none}}
.kbqn{position:fixed;left:50%;bottom:110px;transform:translateX(-50%);z-index:90;max-width:min(620px,92vw);box-sizing:border-box;display:flex;align-items:flex-start;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:var(--dsw-alias-bg-layer-2,#2a2a30);box-shadow:var(--dsw-elevation-panel,0 8px 28px rgba(0,0,0,.35));color:var(--dsw-alias-label-primary,#e9e9ee);font-size:13px;line-height:1.45}
.kbqn-text{flex:1 1 auto;min-width:0}
.kbqn-act{flex:0 0 auto;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:transparent;color:inherit;border-radius:10px;padding:5px 10px;font:inherit;cursor:pointer;white-space:nowrap}
.kbtr{display:flex;flex-direction:column;align-items:flex-start;gap:6px}
.kbba{position:relative;width:calc(100% - 32px);max-width:calc(var(--dsh-chat-content-width, 716px) + 32px);margin:0 auto 10px;padding:14px 16px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;border:1px solid var(--dsw-alias-border-l2, #3a3a35);border-radius:14px;background:var(--dsw-alias-bg-layer-2, #252523);color:var(--dsw-alias-label-primary, #f2f1ea);text-align:start}
.kbba[data-tone="warn"]{border-color:color-mix(in srgb, var(--dsw-alias-state-warn-primary, #e0a33e) 40%, transparent);background:color-mix(in srgb, var(--dsw-alias-state-warn-primary, #e0a33e) 6%, var(--dsw-alias-bg-base, #262624))}
.kbba[data-tone="bad"]{border-color:color-mix(in srgb, #d92d20 50%, transparent);background:color-mix(in srgb, #d92d20 8%, var(--dsw-alias-bg-base, #262624))}
.kbba p{margin:0;padding:0;text-indent:0;overflow-wrap:anywhere}
.kbba .kbba-title{font-size:14px;font-weight:700}
.kbba .kbba-text{font-size:13px;color:var(--dsw-alias-label-secondary, #b9b7ae)}
.kbba-acts{display:flex;flex-wrap:wrap;gap:10px;margin-top:2px}
.kbba-btn{flex:1 1 200px;min-height:36px;padding:6px 14px;border:1px solid var(--dsw-alias-border-l3, #55554e);border-radius:9px;background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:600;line-height:1.35;cursor:pointer}
.kbba-btn[data-tone="main"]{border-color:#d92d20;background:#d92d20;color:#fff;font-weight:700}
.kbba-link{align-self:flex-start;min-height:32px;padding:0;border:0;background:transparent;color:inherit;font:inherit;font-size:13px;text-decoration:underline;text-align:start;cursor:pointer}
.kbba button:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
@media (max-width:700px){.kbba-btn,.kbba-link{min-height:44px}}
.kbctask-row{display:flex;flex-direction:column;gap:4px;padding:8px 0;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25))}
.kbctask-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.kbctask-name{font-size:13px;font-weight:600;flex:1 1 200px;min-width:0;overflow-wrap:anywhere}
.kbctask-state{font-size:12px;padding:2px 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l3,#55554e);white-space:nowrap}
.kbctask-state[data-state="running"]{border-color:color-mix(in srgb,#3b82f6 60%,transparent)}
.kbctask-state[data-state="done"]{border-color:color-mix(in srgb,var(--dsw-alias-state-success-primary, #8fd19e) 60%,transparent)}
.kbctask-state[data-state="failed"],.kbctask-state[data-state="stopped"]{border-color:color-mix(in srgb,#d92d20 60%,transparent)}
.kbctask-steps{margin:0;padding-inline-start:18px;font-size:12.5px;color:var(--dsw-alias-label-secondary,#b9b7ae)}
.kbctask-stop{flex:0 0 auto;min-height:30px;padding:4px 12px;border:1px solid var(--dsw-alias-border-l3,#55554e);border-radius:9px;background:transparent;color:inherit;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
@media (max-width:700px){.kbctask-stop{min-height:44px}}
.kbtr-act{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));background:transparent;color:inherit;border-radius:10px;padding:5px 10px;font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap}
.kbtr-act:hover{background:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.14))}
.kbqn-act:hover{background:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.14))}
.kbqn-x{flex:0 0 auto;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#a0a0aa);font-size:18px;line-height:1;cursor:pointer;padding:0 2px}
.kbfp-mhead{display:flex;align-items:center;gap:10px;width:100%;min-height:40px;box-sizing:border-box;padding:0 10px;border:none;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.kbfp-mhead:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbfp-mheadtxt{flex:1 1 auto;min-width:0}
.kbfp-mheadname{display:block;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbfp-mheadsub{display:block;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.kbfp-mhead svg{flex:none;color:var(--dsw-alias-label-tertiary)}
.kbfp-tile{position:relative}
.kbfp-tile[data-update=true]::after{content:"";position:absolute;top:-3px;right:-3px;width:10px;height:10px;border-radius:50%;background:#f5a524;border:2px solid var(--dsw-alias-bg-layer-1)}
.kbfp-mtail{flex:none;margin-inline-start:auto;white-space:nowrap;font-size:12px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.kbfp-mpill{flex:none;margin-inline-start:auto;height:22px;padding:0 10px;border-radius:99px;display:inline-flex;align-items:center;background:#f5a524;color:color-mix(in srgb,#f5a524 10%,black);font-size:12px;font-weight:650;white-space:nowrap}
.kbfp-mitem:hover .kbfp-mpill,.kbfp-mitem:focus-visible .kbfp-mpill{filter:brightness(1.06)}
.kbfp-mplan{margin:3px 0;box-sizing:border-box;padding:0 10px;border-radius:10px;background:var(--dsw-alias-interactive-bg-hover)}
.kbfp-mplanline{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:36px}
.kbfp-mplanname{font-size:14px;font-weight:600;text-transform:capitalize}
.kbfp-mplanname[data-plan="none"]{text-transform:none}
.kbfp-mcta{flex:none;height:26px;padding:0 12px;border:none;border-radius:10px;background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground);font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.kbfp-mcta:hover{background:var(--dsw-alias-button-primary-hover)}
.kbfp-msep{height:1px;margin:5px 0;background:var(--dsw-alias-border-l2)}
/* Liste des sessions de la barre latérale : l'ascenseur natif restait affiché en permanence, collé juste au-dessus du menu du bas
   (un « trait » parasite). Il n'apparaît plus qu'au survol de la liste. */
/* Filet dégradé natif au-dessus de la carte utilisateur : retiré (demande 01/10). */
[class*="_footArea"]::before{display:none!important}
[class*="_regionArea"] [class$="_list"]{scrollbar-width:thin;scrollbar-color:transparent transparent}
[class*="_regionArea"] [class$="_list"]:hover{scrollbar-color:var(--dsw-alias-scrollbar-bg-l2) transparent}
.kbfp-mitems{display:flex;flex-direction:column}
.kbfp-mitem{display:flex;align-items:center;gap:10px;width:100%;min-height:34px;box-sizing:border-box;padding:0 10px;border:none;border-radius:10px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;font-weight:500;text-align:left;cursor:pointer;text-decoration:none}
.kbfp-mitem:hover{background:var(--dsw-alias-interactive-bg-hover)}
/* the plan card pads its rows already (10 px): its « Usage limits » row sat 10 px right of every row outside the card, icon and word (same defect as the phone's, fixed below) */
.kbfp-mplan .kbfp-mitem{padding-inline:0}
.kbfp-mitem > svg{flex:none;margin:0 5px;color:var(--dsw-alias-label-secondary)}
.kbfp-mlab{flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbfp-mext{flex:none;color:var(--dsw-alias-label-tertiary)}
.kbfp-mamber > svg{color:var(--dsw-alias-state-warn-primary)}
/* the amber token is a fill: 2.2:1 on white as the gift icon of the menu */
body:not([data-ds-dark-theme]) .kbfp-mamber > svg{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary))}
/* the plain error token is 4.2:1 on the dark menu; mixed 20% toward the text colour it is 5.5:1 there and 6.3:1 on white */
.kbfp-mout{color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 80%,var(--dsw-alias-label-primary))}
.kbfp-mout > svg{color:inherit}
.kbfp-seg{display:flex;gap:2px;padding:2px;border-radius:8px;background:var(--dsw-alias-bg-base)}
.kbfp-seg button{width:28px;height:24px;padding:0;border:none;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);display:flex;align-items:center;justify-content:center;cursor:pointer}
.kbfp-seg button.on{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}
@media (max-width:700px),(max-height:500px) and (pointer:coarse){.kbfp-menu [data-kb="menu-appearance"]{min-height:44px}.kbfp-seg button{width:44px;height:40px}}
.kbfp-msub{padding:8px 10px 6px;font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary)}
.kbfp-switchbody{display:flex;flex-direction:column}
/* La sélection d'espace, gabarit maquette : ACTIF = carte surélevée (fond
   interactif, coche à droite), les autres des rangées nues ; « Créer un
   espace » porte son + comme les autres icônes du menu. */
.kbfp-wsitem{display:flex;align-items:center;gap:10px;width:100%;box-sizing:border-box;padding:6px 10px;border:none;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.kbfp-wsitem:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbfp-wsitem.on{background:var(--dsw-alias-interactive-bg-hover)}
.kbfp-wstile{flex:none;width:28px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-family:ui-monospace,monospace;font-weight:700;font-size:11px}
.kbfp-wstxt{flex:1 1 auto;min-width:0}
.kbfp-wsname{display:block;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbfp-wssub{display:block;font-size:11.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.kbfp-wscheck{flex:none;display:flex;color:var(--dsw-alias-label-primary)}
.kbfp-wsact{min-height:34px;padding-top:0;padding-bottom:0}
.kbfp-wsact .kbfp-wsname{font-weight:500}
.kbfp-wsplus{flex:none;width:28px;height:28px;display:flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-secondary)}
/* A team's own colour: the same on its tile (the card, the menu, the list) and on the composer's pill. White letters on each of them (4.5:1 or more). */
[data-kb-hue="violet"]{--kbh:#6d4cff}
[data-kb-hue="teal"]{--kbh:#0f766e}
[data-kb-hue="amber"]{--kbh:#b45309}
[data-kb-hue="rose"]{--kbh:#be123c}
[data-kb-hue="blue"]{--kbh:#2563eb}
[data-kb-hue="green"]{--kbh:#15803d}
.kbfp-tile[data-kb-hue],.kbfp-wstile[data-kb-hue]{background:var(--kbh);color:#fff}
/* The usage at the end of a space's row: the percent over a thin bar (the card's own meter, smaller). */
.kbfp-wsuse{flex:none;flex-direction:column;align-items:flex-end;gap:3px;margin-top:0;width:32px}
.kbfp-wsuse .kbfp-usebar{width:100%;min-width:0;height:3px}
.kbfp-wsuse .kbfp-usepct{min-width:0}
/* The plan card by role: the actions beside the plan's name, then a bar per window. */
.kbfp-mplanacts{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px}
.kbfp-mghost{background:transparent;color:var(--dsw-alias-label-primary);box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l3,var(--dsw-alias-border-l2))}
.kbfp-mghost:hover{background:var(--dsw-alias-interactive-bg-hover)}
.kbfp-mwin{padding:2px 0 8px}
.kbfp-mwinhead{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:12px;font-weight:500}
.kbfp-mwin .kbfp-use{margin-top:5px}
.kbfp-mwin .kbfp-usebar{height:5px}
.kbfp-mwinnote{display:block;margin-top:4px;font-size:11.5px;line-height:1.3;color:var(--dsw-alias-label-tertiary)}
.kbfp-mwinnote[data-full="true"]{color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 55%,var(--dsw-alias-label-primary))}
.kbfp-cardmain:disabled{cursor:progress}
/* The cues of a team space, in the composer's dock and the new chat's options row: a pill on memory (the team's colour), a pill on the working folder. Text in the colour mixed
   toward the page's own text so it reads on both schemes; the tinted fill and ring only carry the colour. */
.kbcue{display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;max-width:100%}
.kbcue-pill{display:inline-flex;align-items:center;max-width:100%;box-sizing:border-box;height:24px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:500;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:color-mix(in srgb,var(--kbh,var(--dsw-alias-label-secondary)) 55%,var(--dsw-alias-label-primary));background:color-mix(in srgb,var(--kbh,var(--dsw-alias-label-secondary)) 16%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--kbh,var(--dsw-alias-label-secondary)) 40%,transparent)}
.kbcue-folder{--kbh:var(--dsw-alias-label-secondary)}
/* The chat's simple view hides every other thing in the composer's dock; these cues say whose space the message goes to, so they stay (the selector is made heavier than the fold's). */
html[data-kb-chat-fold="1"][data-kb-chat-fold] [data-slot="conversation.composer.dock"] .kbcue[data-kb="space-cue"]{display:inline-flex!important}
@media (max-width:520px){.kbcue-pill{font-size:11.5px;padding:0 8px}}
/* The question of a connected app (journey UJ-203) takes the dock's whole row, as the engine's own card takes the composer's: the context gauge wraps under it instead of squeezing it. */
[data-composer-dock]:has([data-kb="connector-ask"]){flex-wrap:wrap}
/* Rail replié : la carte se réduit à sa tuile, centrée. */
.kbfp-tight2 .kbfp-card{justify-content:center;padding:4px;width:auto}
.kbfp-tight2 .kbfp-cardtxt,.kbfp-tight2 .kbfp-ico{display:none}
[class*="collapsed"] .kbfp-cardtxt,[class*="collapsed"] .kbfp-ico{display:none}
[class*="collapsed"] .kbfp-card{justify-content:center;padding:4px}
/* Placement dans le pied (plugin Kybernos) : TOUT EN BAS — le pied du shell
   est redevenu un empilement simple, la carte est le dernier élément visible
   (l'engrenage natif est masqué, son panneau s'ouvre depuis le menu). */
.kbfp-cardwrap{position:relative;width:100%;min-width:0;display:flex;justify-content:flex-start}
.kbl-page{display:flex;flex-direction:column;gap:14px;max-width:640px}
.kbl-head{margin:0 0 6px}
.kbl-card{display:flex;flex-direction:column;gap:10px;padding:18px;border-radius:16px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.kbl-card.kbl-sug{border-style:dashed;border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,var(--dsw-alias-border-l1));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 4%,var(--dsw-alias-bg-layer-1))}
.kbl-sugh{display:flex;align-items:center;gap:6px;font-size:14px}.kbl-sugh .kbl-count{margin-inline-start:auto}
.kbl-sugtext{margin:0;white-space:pre-wrap;padding:10px 12px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);font:12.5px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--dsw-alias-label-primary);overflow-x:auto}
.kbl-sect{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a8a93)}
.kbl-area{box-sizing:border-box;width:100%;min-height:120px;padding:10px 12px;border-radius:11px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:1.45;resize:vertical}
.kbl-area:hover{border-color:var(--dsw-alias-border-l3)}
.kbl-area:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4f7cff);outline-offset:1px}
.kbl-area:disabled{opacity:.6}
.kbl-area::placeholder{color:var(--dsw-alias-label-tertiary)}
.kbl-count{align-self:flex-end;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}
.kbl-ct{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap}
.kbl-ctt{display:flex;flex-direction:column;gap:2px;flex:1 1 220px;min-width:0}
.kbl-ctt strong{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary)}
.kbl-cts{font-size:12.5px;line-height:1.4;color:var(--dsw-alias-label-secondary)}
.kbl-badge{display:inline-flex;align-items:center;font-size:11.5px;font-weight:600;padding:2px 9px;border-radius:999px;white-space:nowrap;color:color-mix(in srgb,var(--dsw-alias-brand-primary) 70%,var(--dsw-alias-label-primary));background:color-mix(in srgb,var(--dsw-alias-brand-primary) 12%,transparent);border:.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 35%,transparent)}
.kbl-banner{padding:11px 14px;border-radius:12px;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-primary);background:color-mix(in srgb,var(--dsw-alias-state-info-primary) 8%,var(--dsw-alias-bg-layer-1));border:1px solid color-mix(in srgb,var(--dsw-alias-state-info-primary) 32%,var(--dsw-alias-bg-layer-1))}
.kbl-ins{max-width:none}
.kbl-line{margin:0;font-size:14px;color:var(--dsw-alias-label-primary)}
.kbl-note{margin:0}
.kbl-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kbl-advb{display:inline-flex;align-items:center;gap:6px;align-self:flex-start;padding:6px 4px;border:0;background:none;font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbl-advb:hover{color:var(--dsw-alias-label-primary)}
.kbl-advb:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4f7cff);outline-offset:2px;border-radius:6px}
.kbl-advc{display:inline-flex;transform:rotate(-90deg);transition:transform .15s}.kbl-advc.open{transform:rotate(0)}
.kbl-adv{display:flex;flex-direction:column;gap:10px}
.kbl-advbody{display:flex;flex-direction:column;gap:14px}
@media (prefers-reduced-motion: reduce){.kbl-advc{transition:none}}
.kbl-ok{font-size:13px;color:var(--dsw-alias-label-secondary)}
/* Settings › Account (« My account », « Referral »), drawn as the approved mockup: the card of the Servers page, then rows like DSH's own General page. */
.kbl-page.kbl-acc{gap:18px;max-width:720px;font-size:14px;line-height:1.5;color:var(--dsw-alias-label-primary,inherit)}
.kbl-acc,.kbl-acc *{box-sizing:border-box}
.kbl-acc .kbl-head{margin:0}
.kbl-hero{display:flex;align-items:center;flex-wrap:wrap;gap:14px;padding:12px 16px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));border-radius:14px;background:var(--dsw-alias-bg-layer-1,transparent)}
.kbl-tile{flex:none;display:flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:11px;font-size:16px;font-weight:700;background:var(--dsw-alias-brand-primary,currentColor);color:var(--dsw-alias-label-primary-inverted,#fff)}
.kbl-tile svg{width:20px;height:20px}
.kbl-who{flex:1;min-width:190px;display:flex;flex-direction:column;gap:2px}
.kbl-name{font-size:15px;font-weight:600;overflow-wrap:anywhere}
.kbl-role{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,inherit);overflow-wrap:anywhere}
.kbl-tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:3px}
.kbl-tag{display:inline-flex;align-items:center;padding:1px 9px;border-radius:999px;font-size:11px;font-weight:600;line-height:1.5;white-space:nowrap;background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.08));color:var(--dsw-alias-label-secondary,inherit)}
.kbl-tag.on{background:var(--dsw-alias-state-success-tertiary,rgba(34,197,94,.14));color:var(--dsw-alias-state-success-primary,#22c55e)}
body:not([data-ds-dark-theme]) .kbl-tag.on{color:var(--kybernos-ok-ink,#166534)}
.kbl-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:30px;padding:0 14px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));background:transparent;color:var(--dsw-alias-label-primary,inherit);font:inherit;font-size:13px;font-weight:600;line-height:18px;cursor:pointer;white-space:nowrap}
.kbl-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05))}
.kbl-btn:disabled{cursor:not-allowed;opacity:.4}
.kbl-btn.primary,.kbl-btn.primary:hover:not(:disabled){border-color:transparent;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4f7cff));color:var(--dsw-alias-label-primary-foreground,#fff)}
.kbl-btn.primary:hover:not(:disabled){filter:brightness(.92)}
.kbl-btn.quiet{border-color:transparent}
.kbl-btn.danger{color:var(--dsw-alias-state-error-primary,#d33);border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d33) 45%,transparent)}
.kbl-btn:focus-visible,.kbl-link:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4f7cff);outline-offset:2px}
.kbl-sec{display:block}
.rfp-hero{display:flex;flex-direction:column;align-items:center;gap:14px;padding:28px 24px 22px;border-radius:18px;text-align:center;border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#f07a2a) 35%,transparent);background:linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-brand-primary,#f07a2a) 16%,transparent),color-mix(in srgb,var(--dsw-alias-brand-primary,#f07a2a) 3%,transparent))}
.rfp-hero-mark{width:56px;height:56px;border-radius:16px;display:grid;place-items:center;background:var(--dsw-alias-brand-primary,#f07a2a);color:var(--dsw-alias-label-primary-inverted,#fff)}
.rfp-hero-h{margin:0;font-size:26px;line-height:1.2;font-weight:700;letter-spacing:-.01em;text-wrap:balance}
.rfp-both{display:grid;grid-template-columns:1fr 1fr;gap:10px;width:100%;max-width:520px}
.rfp-side{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:12px;background:var(--dsw-alias-bg-layer-1,transparent);border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));font-size:13px;color:var(--dsw-alias-label-secondary)}
.rfp-side b{color:var(--dsw-alias-label-primary);font-size:14px}
.rfp-cta{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center}
.kbl-btn.rfp-big{height:42px;padding:0 26px;font-size:15px;font-weight:600}
.rfp-mode{display:inline-flex;padding:3px;border-radius:999px;background:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.1));border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25))}
.rfp-mode button{border:none;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;padding:5px 14px;border-radius:999px;cursor:pointer}
.rfp-mode button[aria-selected="true"]{background:var(--dsw-alias-bg-layer-3,rgba(127,127,127,.25));color:var(--dsw-alias-label-primary);font-weight:600}
.rfp-services{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.rfp-svc{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px 0 6px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l3,rgba(127,127,127,.3));color:var(--dsw-alias-label-primary);text-decoration:none;font-size:13px}
.rfp-svc:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.rfp-svc-dot{width:24px;height:24px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:700;font-size:12px;background:#6b7280}
.rfp-svc-dot[data-svc="whatsapp"]{background:#128C7E}.rfp-svc-dot[data-svc="x"]{background:#000}.rfp-svc-dot[data-svc="linkedin"]{background:#0A66C2}.rfp-svc-dot[data-svc="facebook"]{background:#1877F2}.rfp-svc-dot[data-svc="email"]{background:#5B6CF0}
.rfp-mobile{display:flex;flex-direction:column;align-items:center;gap:6px}
.rfp-qr{width:168px;height:168px;border-radius:10px}
.kbl-subtitle{margin:22px 0 4px;font-size:16px;font-weight:600;line-height:1.3;color:var(--dsw-alias-label-primary)}
.kbl-subtext{margin:12px 0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#8a8a93)}
.kbl-row{display:flex;align-items:center;gap:8px;padding:16px 0;border-bottom:.5px solid var(--dsw-alias-border-l2)}
.kbl-rowtext{display:flex;flex-direction:column;gap:4px;flex:1;min-width:0;padding-inline-end:16px}
.kbl-rowtitle{font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.kbl-rowdesc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,#8a8a93);overflow-wrap:anywhere}
.kbl-rowctl{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.kbl-code{font-family:var(--ds-font-family-code,ui-monospace,Menlo,monospace);font-size:20px;line-height:21px;letter-spacing:.08em;color:var(--dsw-alias-label-primary);user-select:all}
.kbl-redeem{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 0}
.kbl-input{flex:1;min-width:0;max-width:280px;height:36px;padding:0 14px;border-radius:18px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:14px}
.kbl-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4f7cff);outline-offset:1px}
.kbl-small{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,inherit)}
.kbl-link{font:inherit;color:inherit;background:none;border:0;padding:0;text-decoration:underline;cursor:pointer}
.kbl-said{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.kbl-said:empty{position:absolute;width:1px;height:1px;overflow:hidden}
@media (max-width:560px){.kbl-acc .kbl-row{flex-wrap:wrap}.kbl-acc .kbl-rowtext{flex-basis:auto;min-width:min(100%,260px)}.kbl-acc .kbl-rowctl{justify-content:flex-start}.kbl-acc .kbl-row.short{flex-wrap:nowrap}.kbl-acc .kbl-row.short .kbl-rowtext{min-width:0}}
/* A phone: nothing on these pages under 15.5 px as seen (mock-up of 2026-11-26), titles and buttons at 17. */
@media (max-width:600px){.kbl-redeem .kbl-input{flex:1 1 100%;max-width:none;height:44px;font-size:16px}.rfp-svc{height:44px}}
@media (max-width:600px){.kbl-page :is(.kbl-rowtitle,.kbl-line,.kbl-subtitle,.kbl-quiet,.kbl-avatar,.kbl-card button){font-size:var(--kbmob-t-sub,14px)}.kbl-page :is(.kbl-rowdesc,.kbl-tag,.kbl-sect,.kbl-sect *,.kbl-card button *){font-size:var(--kbmob-t-min,13px)}}
/* « Your setup » */
.kbys{display:flex;flex-direction:column;gap:14px;scroll-margin-top:16px}
.kbys-head{display:flex;flex-direction:column;align-items:flex-start;gap:6px}
.kbys-head .kbl-subtitle{margin:6px 0 0;outline:none}
.kbys-head .kbl-subtext{margin:0}
.kbys-head>.kbl-btn{margin-inline-start:-14px}
.kbys-steps{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a8a93)}
.kbys-steps li:not(:last-child)::after{content:"›";margin-inline-start:6px}
.kbys-steps li[aria-current]{color:var(--dsw-alias-label-primary);font-weight:600}
.kbys-from{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbys-pick{cursor:pointer;align-items:flex-start}
.kbys-pick.off{cursor:not-allowed;opacity:.55}
.kbys-pick>input{width:16px;height:16px;margin:3px 4px 0 0;flex:none;accent-color:var(--dsw-alias-brand-primary,#4f7cff)}
.kbys-size{flex:none;font-size:12px;line-height:22px;color:var(--dsw-alias-label-tertiary,#8a8a93);font-variant-numeric:tabular-nums}
.kbys-note{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:12px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1,transparent);font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}
.kbys-note b{font-size:13px;color:var(--dsw-alias-label-primary)}
.kbys-note .kbl-actions{margin-top:6px}
.kbys-note.warn{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#e0a33e) 55%,transparent)}
.kbys-note.bad{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d33) 55%,transparent)}
.kbl-sec>.kbl-row+.kbl-actions{margin-top:12px}
.kbys form{display:flex;flex-direction:column;gap:14px}
.kbys-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 0;border-top:.5px solid var(--dsw-alias-border-l2)}
.kbys-fold{font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbys-fold>summary{cursor:pointer;padding:6px 0}
.kbys-fold .kbl-row{padding:10px 0}
.kbys-bar{height:6px;border-radius:999px;overflow:hidden;background:var(--dsw-alias-interactive-bg-active,rgba(127,127,127,.2))}
.kbys-bar>i{display:block;height:100%;border-radius:inherit;background:var(--dsw-alias-brand-primary,#4f7cff);transition:width .4s}
.kbys-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.kbys-field{display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.kbys-field .kbl-input{flex:none;width:100%;max-width:none;box-sizing:border-box}
.kbys-drop{display:flex;flex-direction:column;align-items:center;gap:12px;padding:32px 16px;border-radius:14px;border:1px dashed var(--dsw-alias-border-l3);font-size:13px;color:var(--dsw-alias-label-secondary);text-align:center}
.kbys-read{max-height:340px;overflow:auto;padding:12px 14px;border-radius:12px;border:.5px solid var(--dsw-alias-border-l2);font-size:12px;color:var(--dsw-alias-label-secondary)}
.kbys-read pre{margin:4px 0 14px;white-space:pre-wrap;overflow-wrap:anywhere;font-family:var(--ds-font-family-code,ui-monospace,Menlo,monospace)}
@media (prefers-reduced-motion:reduce){.kbys-bar>i{transition:none}}
@media (max-width:600px){.kbl-acc .kbys{padding:14px 16px}.kbys :is(.kbl-btn,.kbl-input){min-height:44px;font-size:16px}.kbys-steps,.kbys-note,.kbys-size,.kbys-fold,.kbys-from,.kbys-field{font-size:var(--kbmob-t-sub,14px);line-height:1.4}.kbys-note b{font-size:inherit}.kbl-acc .kbl-row.kbys-pick{flex-wrap:nowrap}.kbl-acc .kbys-pick .kbl-rowtext{min-width:0}.kbys-foot .kbl-rowctl{flex:1 1 100%}.kbys-foot .kbl-btn{flex:1}}
${PADLOCK_CSS}
`

    /** Entry arrow (« Sign in » CTA) — Lucide `log-in` stroke. */
    const EnterIcon = (props) => h('svg', {
      width: (props !== undefined && props !== null && typeof props.size === 'number') ? props.size : 15,
      height: (props !== undefined && props !== null && typeof props.size === 'number') ? props.size : 15,
      viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true',
    },
    h('path', { d: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    h('path', { d: 'm10 17 5-5-5-5', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    h('path', { d: 'M15 12H3', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' }))

    /** Workspace switch — Lucide `chevrons-up-down` stroke, the one from the mockup. */
    const SwapIcon = (props) => h('svg', {
      width: (props !== undefined && props !== null && typeof props.size === 'number') ? props.size : 15,
      height: (props !== undefined && props !== null && typeof props.size === 'number') ? props.size : 15,
      viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true',
    },
    h('path', { d: 'm7 15 5 5 5-5', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    h('path', { d: 'm7 9 5-5 5 5', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' }))

    /** Gear (Lucide settings stroke) — mockup: the workspace page. */
    const GearIcon = (props) => h('svg', {
      width: (props !== undefined && props !== null && typeof props.size === 'number') ? props.size : 15,
      height: (props !== undefined && props !== null && typeof props.size === 'number') ? props.size : 15,
      viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true',
    },
    h('path', { d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    h('circle', { cx: 12, cy: 12, r: 3, stroke: 'currentColor', strokeWidth: 1.8 }))

    /* ── Icons of the unified menu (30/09 rework) — Lucide strokes, like the rest
       of the footer: each menu entry carries its glyph, only the appearance row has a
       light/dark segment instead of an icon. ── */
    const svgIcon = (paths, props) => h('svg', {
      width: (props !== undefined && props !== null && typeof props.size === 'number') ? props.size : 18,
      height: (props !== undefined && props !== null && typeof props.size === 'number') ? props.size : 18,
      viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true',
    }, paths())

    const BellIcon = (props) => svgIcon(() => [
      h('path', { key: 'b', d: 'M6 9a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7z', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      h('path', { key: 'c', d: 'M10 20a2 2 0 0 0 4 0', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const UserIcon = (props) => svgIcon(() => [
      h('circle', { key: 'a', cx: 12, cy: 8, r: 4, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('path', { key: 'b', d: 'M4 21c0-4 3.6-7 8-7s8 3 8 7', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    // My subscription: a bank card.
    const CardIcon = (props) => svgIcon(() => [
      h('rect', { key: 'a', x: 3, y: 5.5, width: 18, height: 13, rx: 2.5, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('path', { key: 'b', d: 'M3.5 10h17M7 14.5h4', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' }),
    ], props)

    const GiftMenuIcon = (props) => svgIcon(() => [
      h('rect', { key: 'a', x: 3, y: 8, width: 18, height: 4, rx: 1, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('path', { key: 'b', d: 'M12 8v13M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const UpdateIcon = (props) => svgIcon(() => [
      h('circle', { key: 'a', cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('path', { key: 'b', d: 'M12 7.5v8M8.5 12.5l3.5 3.5 3.5-3.5', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const SunMenuIcon = (props) => svgIcon(() => [
      h('circle', { key: 'a', cx: 12, cy: 12, r: 4, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('path', { key: 'b', d: 'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' }),
    ], props)

    const MoonMenuIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const ExtIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M7 17L17 7M8 7h9v9', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const MsgMenuIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M4 5h16v11H9l-5 4z', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const OutIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5M15 8l4 4-4 4M19 12H9', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const BuildingIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16M14 10h5a1 1 0 0 1 1 1v10M2 21h20M8 8h2M8 12h2M8 16h2', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const CheckIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M5 12.5l4.5 4.5L19 7', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const UpgradeIcon = (props) => svgIcon(() => [
      h('circle', { key: 'a', cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('path', { key: 'b', d: 'M12 16.5v-9M8.5 11l3.5-3.5 3.5 3.5', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const PlusIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M12 5v14M5 12h14', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' }),
    ], props)

    const LinkIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      h('path', { key: 'b', d: 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    // Usage limits: a gauge.
    const UsageIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M4.5 17a8.5 8.5 0 1 1 15 0', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' }),
      h('path', { key: 'b', d: 'M12 13.5 15.5 9.5', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' }),
      h('circle', { key: 'c', cx: 12, cy: 14, r: 1.6, stroke: 'currentColor', strokeWidth: 1.75 }),
    ], props)
    // Display (the preset: Assistant, Cowork): two sliders.
    const TranslateIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M4 6h9M8.5 4v2M11 6c-.8 4-3.6 7-7 8.5M6 9c1.200 2.700 3.200 4.500 5.500 5.5', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      h('path', { key: 'b', d: 'M12.5 20l4-9 4 9M14 17h5', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    const DisplayIcon = (props) => svgIcon(() => [
      h('path', { key: 'a', d: 'M4 8h8M18 8h2M4 16h2M12 16h8', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' }),
      h('circle', { key: 'b', cx: 15, cy: 8, r: 3, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('circle', { key: 'c', cx: 9, cy: 16, r: 3, stroke: 'currentColor', strokeWidth: 1.75 }),
    ], props)

    const ContrastIcon = (props) => svgIcon(() => [
      h('circle', { key: 'a', cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('path', { key: 'b', d: 'M12 3v18M12 3a9 9 0 0 1 0 18z', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' }),
    ], props)

    const GlobeIcon = (props) => svgIcon(() => [
      h('circle', { key: 'a', cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('path', { key: 'b', d: 'M3 12h18M12 3a15.3 15.3 0 0 1 4 9 15.3 15.3 0 0 1-4 9 15.3 15.3 0 0 1-4-9 15.3 15.3 0 0 1 4-9z', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' }),
    ], props)

    const HelpIcon = (props) => svgIcon(() => [
      h('circle', { key: 'a', cx: 12, cy: 12, r: 9, stroke: 'currentColor', strokeWidth: 1.75 }),
      h('path', { key: 'b', d: 'M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.5M12 17h.01', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' }),
    ], props)

    // <share-said>
    /** How much of `whole` is `part`, as the app says it: the plan's use is a percentage, never dollars (owner, 2026-11-30). Null when there is nothing to divide by:
     *  never an invented figure. 0 is only « nothing » and 100 only « all of it »: in between it stays 1 to 99, and past the whole it goes over 100. */
    const shareSaid = (part, whole) => {
      const p = Number(part)
      const w = Number(whole)
      if (!Number.isFinite(p) || !(w > 0)) return null
      if (p <= 0) return 0
      const said = Math.round((p / w) * 100)
      return p < w ? Math.min(99, Math.max(1, said)) : Math.max(100, said)
    }
    /** The words for a free trial: the key and the days left (`ends` is the server's date). A started day counts; a date that is not there, or is over, says only « Free trial ». Pure. */
    const trialWords = (ends, now) => {
      const left = typeof ends === 'string' ? Date.parse(ends) - now : NaN
      if (!(left > 0)) return ['trialOn', 0]
      const n = Math.ceil(left / 86400000)
      return left < 86400000 ? ['trialLastDay', 0] : (n === 1 ? ['trialOneDay', 1] : ['trialDays', n])
    }
    // </share-said>

    // <space-face:begin> how a workspace and its plan look, in ONE place (test-cloud-client.mjs plays this block on its own, with <share-said>)
    /** Initials for the avatar: two letters at most, never empty. */
    const initiales = (nom, email) => {
      const nomPropre = typeof nom === 'string' ? nom.trim() : ''
      const local = typeof email === 'string' && email.indexOf('@') > 0 ? email.slice(0, email.indexOf('@')) : ''
      const brut = nomPropre !== '' ? nomPropre : local
      const tokens = brut.split(/[\s._-]+/).filter((m) => m !== '')
      if (tokens.length === 0) return '?'
      if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase()
      return (tokens[0].charAt(0) + tokens[1].charAt(0)).toUpperCase()
    }
    // The name a person sees for a workspace: the personal one is « Personal » (the server stores it as « My workspace »), a team keeps its own name. `t` is the
    // translator of the caller (this helper lives outside the component that owns it).
    const nomAffiche = (w, t) => (w !== null && typeof w === 'object' && (w.personal === true || w.name === 'My workspace') ? t('wsPersonal') : (w !== null && typeof w === 'object' && typeof w.name === 'string' ? w.name : ''))
    // The ONE place that says how a workspace looks: the name a person sees and the initials of THAT name. The card, the menu's head, both team lists and the dialogs
    // all come from here, so one workspace has one name and one tile (the list used to cut « My workspace » to MW next to a card that said « Personal » and PE).
    const espaceVue = (w, t) => { const name = nomAffiche(w, t); return { name: name, initials: initiales(name, '') } }
    /** The ACTIVE workspace entry of a status (the first one when none was chosen), or null when the list is empty. */
    const espaceActifEntry = (st) => {
      const espaces = st !== null && st !== undefined && Array.isArray(st.workspaces) ? st.workspaces : []
      const actif = st !== null && st !== undefined && typeof st.active_workspace_id === 'string' ? st.active_workspace_id : null
      const trouve = espaces.filter((w) => w !== null && w.id === actif)[0]
      // A team's own DSH whose team is no longer in the person's list (they were removed, or left): it keeps billing that team, which the server refuses. The card must not fall back to the
      // first entry (Personal): it would say « Personal » on a window that cannot bill it (recette W4, J7).
      if (trouve === undefined && teamLeft(st) === true) return null
      return trouve || espaces[0] || null
    }
    /** True in a team's own DSH (`team_dsh`) when that team is not in the person's list any more. Never throws. */
    const teamLeft = (st) => {
      if (st === null || st === undefined || typeof st.team_dsh !== 'string' || st.team_dsh === '') return false
      const espaces = Array.isArray(st.workspaces) ? st.workspaces : []
      return espaces.filter((w) => w !== null && typeof w === 'object' && w.id === st.team_dsh).length === 0
    }
    /** The ACTIVE workspace of a status, as `espaceVue` shows it (« Team » when the list is empty, « Team you left » in the DSH of a team the person is no longer in). */
    const espaceActifVue = (st, t) => {
      const courant = espaceActifEntry(st)
      if (courant === null && teamLeft(st) === true) return { name: t('teamLeftName'), initials: '–' }
      return courant !== null && courant.name ? espaceVue(courant, t) : { name: t('spaceTitle'), initials: initiales(t('spaceTitle'), '') }
    }
    /** The plan to show for the ACTIVE space. The host reads it from the server (`state.space_plan`); the account's own word (`user.plan`, « team » as soon as the person
     *  is in any team) is only the fallback when that read is not there. `free` is true for a space with no paid plan: the only case that is offered « Upgrade ». `none`: the
     *  space has NO plan at all (a team nobody bought one for): the server refuses every model call there. It is not « Free » (that is a plan) and not an unknown (« — »).
     *  Never the raw lowercase key of an API. */
    const planDeEspace = (state, user) => {
      const sp = state !== null && state !== undefined && state.space_plan !== undefined && state.space_plan !== null && typeof state.space_plan === 'object' ? state.space_plan : null
      const cap = (m) => (typeof m === 'string' && m.trim() !== '' ? m.trim().charAt(0).toUpperCase() + m.trim().slice(1) : null)
      if (sp !== null) return { label: cap(sp.label), free: sp.key === 'free' || sp.key === 'none', none: sp.key === 'none' }
      const brut = user !== null && user !== undefined && typeof user.plan === 'string' ? user.plan.trim() : ''
      return { label: cap(brut), free: brut.toLowerCase() === 'free', none: false }
    }
    /** The plan as the person reads it, in the footer card, the menu and the account card: the name, « No plan » for a team without one, « — » when it is not known. */
    /** The running trial of the ACTIVE space, as the host read it, or null. */
    const trialOfSpace = (state) => {
      const sp = state !== null && state !== undefined && state.space_plan !== null && typeof state.space_plan === 'object' ? state.space_plan : null
      return sp !== null && sp.trial !== null && sp.trial !== undefined && typeof sp.trial === 'object' ? sp.trial : null
    }
    const planNameOf = (state, user, t, now = Date.now()) => {
      const trial = trialOfSpace(state)
      if (trial !== null) { const w = trialWords(trial.ends_at, now); return t(w[0]).replace('{n}', String(w[1])) }
      const info = planDeEspace(state, user)
      return info.none === true ? t('planNone') : (info.label === null ? t('none') : (info.free === true ? t('paFree') : info.label))
    }
    /** The member's own extra budget (kybernos-server ADR 0066) as the account card words it: the share of the cap used (the cap and what is left are money), and the hint with the
     *  share of the cap each pot took. Null where the plan carries none (a personal space, an older server). A cap of 0 is a real answer, said as « none », since it is the default. */
    const extraFaceOf = (extra, t) => {
      if (extra === undefined || extra === null || typeof extra !== 'object') return null
      const usd = (v) => '$' + v
      const pots = extra.used_by_pot !== undefined && extra.used_by_pot !== null && typeof extra.used_by_pot === 'object' ? extra.used_by_pot : {}
      const used = (v) => { const said = shareSaid(v, extra.cap_usd); return said === null ? '—' : t('pctSaid').replace('{pct}', String(said)) }
      const part = (k) => used(typeof pots[k] === 'string' ? pots[k] : '0.00')
      return {
        value: Number(extra.cap_usd) === 0 ? t('extraNone') : t('extraShare').replace('{pct}', used(extra.used_usd)).replace('{cap}', usd(extra.cap_usd)).replace('{left}', usd(extra.left_usd)),
        hint: t('extraShareHint').replace('{models}', part('models')).replace('{cloud}', part('cloud')).replace('{connectors}', part('connectors')),
      }
    }
    // <space-face:end>

    // <plan-top:begin> « Upgrade » is for a plan that has something above it, and it only opens a page: it is only offered where that page can open
    /** True only when the catalogue PROVES nothing is above the active space's plan: a paid Team plan (its seats are bought on the plan page) or the highest level of the
     *  individual plan. Anything not proven (no catalogue, a plan it does not list, Free) is false: the entry then stays. */
    const planIsTop = (sp, plans) => {
      if (sp === null || sp === undefined || typeof sp !== 'object' || Array.isArray(plans) !== true) return false
      const plan = plans.filter((p) => p !== null && typeof p === 'object' && p.key === sp.key)[0]
      if (plan === undefined) return false
      if (plan.kind === 'team') return true
      if (plan.kind !== 'individual' || Array.isArray(plan.components) !== true || plan.components.length === 0) return false
      const highest = plan.components[plan.components.length - 1]
      if (highest === null || typeof highest !== 'object') return false
      const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.trim() !== '' && a.trim().toLowerCase() === b.trim().toLowerCase()
      return same(sp.level, highest.key) || same(sp.level, highest.name) || same(sp.label, highest.name)
    }
    /** Whether the page is on this machine's own address (the core's rule, DSH's own): only then is the host's system browser the person's browser. */
    const loopbackHost = (hostname) => {
      if (typeof hostname !== 'string' || hostname === '') return false
      const h = hostname.toLowerCase()
      if (h === 'localhost' || h === '[::1]') return true
      const parts = h.split('.')
      return parts.length === 4 && parts[0] === '127' && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)
    }
    // <plan-top:end>
    const pageHost = () => { try { return String(window.location.hostname) } catch (e) { return '' } }
    // The plan catalogue (public), read once for the menu and kept for ten minutes: only it says whether a plan is the top one.
    let plansMemo = null
    const readPlans = () => {
      if (plansMemo !== null && Date.now() - plansMemo.at < 600000) return Promise.resolve(plansMemo.plans)
      return callLocal('/plans', 'GET').then((r) => {
        if (r === null || r === undefined || r.ok !== true || Array.isArray(r.plans) !== true) return null
        plansMemo = { at: Date.now(), plans: r.plans }
        return r.plans
      }).catch(() => null)
    }
    // <plan-pitch>
    // What someone who is not on the top plan can be offered: the next level of the catalogue, its price per month and how many times more it allows (the ratio of the two usage
    // multiples, only when both are known). The limit strip under the composer reads it through `window.__KB_UPGRADE__.pitch()`. Pure: the catalogue, the account's plan for the
    // active space (`key`, `level`, `label`) and the person's language and region in, plain numbers out (the caller words them). Null on the top plan or without an individual level.
    const PITCH_EURO_REGIONS = ['AT', 'BE', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK']
    const planPitch = (plans, spacePlan, opts) => {
      if (!Array.isArray(plans)) return null
      const obj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
      const num = (v) => { const n = typeof v === 'number' ? v : parseFloat(v); return Number.isFinite(n) ? n : null }
      const multiple = (c) => { const m = obj(c) && obj(c.display) ? num(c.display.usage_multiple) : null; return m !== null && m > 0 ? m : null }
      const every = []
      for (const p of plans) { if (obj(p) && Array.isArray(p.components)) for (const c of p.components) if (obj(c)) every.push(c) }
      const sp = obj(spacePlan) ? spacePlan : {}
      const spKeys = [sp.key, sp.level].filter((k) => typeof k === 'string' && k !== '')
      const spLabel = typeof sp.label === 'string' ? sp.label.toLowerCase() : ''
      const here = every.filter((c) => spKeys.indexOf(c.key) >= 0 || (spLabel !== '' && String(c.name === undefined ? '' : c.name).toLowerCase() === spLabel))[0]
      const main = plans.filter((p) => obj(p) && p.kind === 'individual' && Array.isArray(p.components))[0]
      if (main === undefined) return null
      const levels = main.components.filter((c) => obj(c) && typeof c.key === 'string' && typeof c.name === 'string')
        .sort((a, b) => (multiple(a) === null ? 1e9 : multiple(a)) - (multiple(b) === null ? 1e9 : multiple(b)))
      const mine = here === undefined ? null : multiple(here)
      const next = levels.filter((c) => here === undefined || (c !== here && (mine === null || (multiple(c) !== null && multiple(c) > mine))))[0]
      if (next === undefined) return null
      const o = obj(opts) ? opts : {}
      const currencies = Array.isArray(main.currencies) ? main.currencies.filter((c) => typeof c === 'string') : []
      const currency = (PITCH_EURO_REGIONS.indexOf(o.region) >= 0 || o.fr === true) && currencies.indexOf('EUR') >= 0 ? 'EUR' : (currencies.indexOf('USD') >= 0 ? 'USD' : (currencies[0] || null))
      const prices = (Array.isArray(next.prices) ? next.prices : []).filter((x) => obj(x) && x.currency === currency && num(x.amount) !== null)
      const yearly = prices.filter((x) => x.interval === 'year')[0]
      const best = yearly || prices.filter((x) => x.interval === 'month')[0]
      const ratio = mine !== null && multiple(next) !== null ? Math.round(multiple(next) / mine * 10) / 10 : null
      return {
        name: next.name,
        key: next.key,
        currency,
        amount: best === undefined ? null : num(best.amount),
        yearly: yearly !== undefined,
        times: ratio !== null && ratio > 1 ? ratio : null,
      }
    }
    // </plan-pitch>
    // <server-down:begin> a server that does not answer is NAMED (the host says which one: its label and host), and the way to another one is offered when there is one
    /** The notice for a host route that failed because the server did not answer: `{ text, canSwitch }`, or null when the answer names no server (the caller keeps its own sentence). */
    const serverDownNote = (r, t, key) => {
      // 'injoignable' is the console link's word, 'reseau' the sign-in's (R-V-06): both mean the server did not answer.
      if (r === null || r === undefined || typeof r !== 'object' || (r.error !== 'injoignable' && r.error !== 'reseau')) return null
      const sv = r.server
      if (sv === null || sv === undefined || typeof sv !== 'object' || typeof sv.name !== 'string' || sv.name.trim() === '' || typeof sv.host !== 'string' || sv.host.trim() === '') return null
      return { text: String(t(typeof key === 'string' ? key : 'srvDownOpen')).replace(/\{(name|host)\}/g, (m, k) => sv[k].trim()), canSwitch: sv.can_switch === true }
    }
    // <server-down:end>

    // <signin-words>
    // What the e-mail sign-in screen says for each refusal the host reports (signin-email.mjs `classify`), and how the terms sentence is cut around its links. Pure.
    const SIGNIN_CODE_LENGTH = 6
    /** The tries the server gives one mailed code (kybernos-server `CODE_ATTEMPTS`). */
    const SIGNIN_CODE_TRIES = 5
    const SIGNIN_ERRORS = { bad_email: 'siBadEmail', expired: 'siExpired', too_many_tries: 'siTooMany', rate_limited: 'siRate', locked: 'siLocked', closed: 'siClosed', start_again: 'siStartAgain', busy: 'siBusy', network: 'siOffline', reseau: 'siOffline' }
    /** A refusal → `{ key, n }` for the translator. `left`: the tries the mailed code still has after a wrong one; null where no count is said (the second step). */
    const signInWords = (res, left) => {
      const error = res !== null && typeof res === 'object' && typeof res.error === 'string' ? res.error : ''
      if (error === 'wrong_code') {
        if (typeof left !== 'number') return { key: 'siWrongPlain' }
        if (left < 1) return { key: 'siTooMany' }
        return { key: left === 1 ? 'siWrongLast' : 'siWrong', n: left }
      }
      return { key: Object.prototype.hasOwnProperty.call(SIGNIN_ERRORS, error) ? SIGNIN_ERRORS[error] : 'siFailed' }
    }
    /** The documents the server publishes (`/legal`) that the page can link to: only web addresses. */
    const signInDocs = (legal) => ['terms', 'privacy'].filter((id) => legal !== null && typeof legal === 'object' && legal.ok === true && legal[id] !== null && typeof legal[id] === 'object' && /^https?:\/\//i.test(String(legal[id].url)))
    /** The key of the sentence for these documents (`accepting`: the step that asks for a yes), or null when there is nothing to accept. */
    const signInTermsKey = (docs, accepting) => (docs.length === 0 ? null : (accepting === true ? 'siYes' : 'siGoOn') + (docs.length === 2 ? 'Both' : (docs[0] === 'terms' ? 'Terms' : 'Privacy')))
    /** « … the {terms} and the {privacy}. » → `[{ text } | { doc }]`. */
    const signInSentence = (words) => String(words).split(/(\{terms\}|\{privacy\})/).filter((s) => s !== '').map((s) => (s === '{terms}' ? { doc: 'terms' } : (s === '{privacy}' ? { doc: 'privacy' } : { text: s })))
    // </signin-words>

    // <subscription-words>
    // « My subscription »: what the page draws from the host's answer (subscription.mjs). Pure. A sentence is [key, blanks]; a blank is a word, or
    // { m, c } money, { d } a date, { t } a date and an hour, { h } an hour alone, { k } another sentence: the page words them in the person's language.
    const SUB_ERRORS = {
      unsupported: 'suUnsupported', network: 'suErrNetwork', injoignable: 'suErrNetwork', billing_disabled: 'suErrDisabled', forbidden: 'suErrForbidden', rate_limited: 'suErrRate',
      provider: 'suErrProvider', payment_provider_error: 'suErrProvider', payment_past_due: 'suErrPastDue', change_in_progress: 'suErrBusy', no_subscription: 'suErrNone',
      not_billed_here: 'suErrElsewhere', managed_on_web: 'suErrTeam', session_ended: 'suErrEnded', not_connected: 'suErrEnded', 'non connecte': 'suErrEnded',
    }
    const subErrorKey = (res) => { const error = res !== null && res !== undefined ? String(res.error) : ''; return Object.prototype.hasOwnProperty.call(SUB_ERRORS, error) ? SUB_ERRORS[error] : 'suErrFailed' }
    const SUB_POTS = { models: 'suPotModels', cloud: 'suPotCloud', connectors: 'suPotConnectors' }
    const subAhead = (iso, now) => typeof iso === 'string' && Date.parse(iso) > now
    const subCents = (v) => Math.round(Number(v) * 100)
    /** The usage card: null when this account has no budgets at all, `unread` when they could not be read. */
    const subUsage = (budgets, now) => {
      if (budgets === null || budgets === undefined) return { unread: true, monthly: false, lines: [] }
      if (budgets.billed !== true) return null
      const lines = []
      for (const pot of budgets.pots) {
        // A pot of nothing (the Free plan) has nothing to draw: what pays is the welcome budget or the added one, below.
        const used = pot.month === null ? null : shareSaid(pot.month.spent, pot.month.limit)
        if (used === null) continue
        const back = subAhead(pot.returns_at, now) ? pot.returns_at : null
        let note = null
        if (pot.state === 'exhausted') note = back !== null ? ['suPotOverBack', { date: { d: back } }] : ['suPotOver', {}]
        else if (pot.state === 'paused') note = back !== null ? ['suPotPausedUntil', { date: { t: back } }] : ['suPotPaused', {}]
        else if (pot.state === 'added') note = ['suPotAdded', {}]
        lines.push({
          // The words may pass 100 % (more than the month's budget was spent); the bar stops there.
          id: pot.key, name: [SUB_POTS[pot.key], {}], value: ['suUsedPct', { pct: { n: used } }],
          percent: pot.state === 'exhausted' ? 100 : Math.min(100, used), level: pot.state === 'exhausted' ? 'full' : (pot.state === 'paused' ? 'wait' : 'ok'), note,
        })
      }
      const monthly = lines.length > 0
      const gift = budgets.welcome
      const left = gift !== null && (gift.expires_at === null || subAhead(gift.expires_at, now)) ? subCents(gift.remaining) : 0
      // `added` is everything that pays beyond the plan, the welcome budget included: what it holds beyond that is money the person added.
      const money = Math.max(0, (budgets.added !== null ? subCents(budgets.added.remaining) : 0) - left)
      // The welcome budget is a share used; once none of it can be spent it is only said where there is no added money either.
      if (gift !== null && (left > 0 || money === 0)) {
        const used = shareSaid(subCents(gift.granted) - left, subCents(gift.granted))
        lines.push(left > 0
          ? { id: 'welcome', name: ['suGift', {}], value: used === null ? ['suNoShare', {}] : ['suUsedPct', { pct: { n: used } }], percent: used, level: 'ok', note: gift.expires_at !== null ? ['suUntil', { date: { d: gift.expires_at } }] : null }
          : { id: 'welcome', name: ['suGift', {}], value: ['suGiftOver', {}], percent: 100, level: 'full', note: null })
      }
      if (money > 0) {
        const next = budgets.added.next_expiry
        // A date that is the welcome budget's own is already said on its line.
        const own = left > 0 && Date.parse(next) === Date.parse(gift.expires_at)
        lines.push({ id: 'added', name: ['suAdded', {}], value: ['suAmount', { amount: { m: (money / 100).toFixed(2), c: 'USD' } }], percent: null, level: 'ok', note: !own && subAhead(next, now) ? ['suNextExpiry', { date: { d: next } }] : null })
      }
      return { unread: false, monthly, lines }
    }
    /** The whole page for a view the host answered (`view.subscription`, `view.budgets`, `view.card`, `view.invoice`). */
    const subscriptionModel = (view, now) => {
      const s = view.subscription
      const name = s.name !== null ? s.name : { k: 'suPlanWord' }
      const store = s.managed_by === 'app_store' || s.managed_by === 'google_play'
      const free = s.state === 'none'
      const out = { free, store, banner: null, title: null, line: null, buttons: [], rows: [], usage: subUsage(view.budgets, now) }
      if (free) {
        out.title = ['suFree', {}]
        out.line = ['suFreeLine', {}]
        out.buttons = [{ id: 'plans', tone: 'main', label: ['suSeePlans', {}] }, { id: 'budget', tone: 'line', label: ['suAddBudget', {}] }]
        return out
      }
      // Bought in a store, or given by the platform owner: nothing to stop, change or pay from here.
      if (store || s.managed_by === 'owner') {
        out.title = ['suName', { name }]
        out.line = [s.managed_by === 'app_store' ? 'suBoughtApple' : (s.managed_by === 'google_play' ? 'suBoughtGoogle' : 'suGranted'), {}]
        return out
      }
      const price = s.price !== null && s.currency !== null ? { m: s.price.amount, c: s.currency } : null
      out.title = price !== null ? [s.price.per === 'year' ? 'suPerYear' : 'suPerMonth', { name, price }] : ['suName', { name }]
      const until = s.ends_at !== null ? s.ends_at : s.period_end
      // In the free trial: how long is left is the first thing the page says, with what happens at the end.
      if (s.trial !== undefined && s.trial !== null) {
        const w = trialWords(s.trial.ends_at, now)
        out.banner = { kind: 'trial', title: [w[0], { n: { n: w[1] } }], text: s.trial.ends_at !== null ? ['suTrialEnds', { date: { d: s.trial.ends_at } }] : null, action: null }
      }
      const change = (tone) => (s.actions.change ? [{ id: 'change', tone, label: ['suChange', {}] }] : [])
      const budget = { id: 'budget', tone: 'line', label: ['suAddBudget', {}] }
      if (s.state === 'payment_failed') {
        const f = s.payment_failed !== null ? s.payment_failed : { free_after: null, ai_paused: false, now_free: false }
        const action = s.actions.manage_card ? { id: 'card', label: ['suUpdateCard', {}] } : null
        out.banner = f.now_free
          ? { kind: 'refused', title: ['suRefusedFree', {}], text: ['suRefusedBack', { name }], action }
          : { kind: 'refused', title: [f.ai_paused ? 'suRefusedPaused' : 'suRefused', {}], text: subAhead(f.free_after, now) ? ['suRefusedBefore', { date: { t: f.free_after } }] : ['suRefusedNow', {}], action }
        out.line = ['suWaiting', {}]
      } else if (s.state === 'stopping') {
        out.banner = {
          kind: 'stopping', title: until !== null ? ['suStopsOn', { name, date: { d: until } }] : ['suStops', { name }], text: ['suNoMoreCharge', {}],
          action: s.actions.resume ? { id: 'resume', label: ['suResume', { name }] } : null,
        }
        out.line = until !== null ? ['suActiveUntil', { date: { d: until } }] : null
        out.buttons = change('plain').concat([budget])
      } else {
        const next = s.next_payment
        if (next !== null && next.amount !== null && next.currency !== null) out.line = ['suNextPayment', { amount: { m: next.amount, c: next.currency }, date: { d: next.date } }]
        else if (next !== null) out.line = ['suNextOn', { date: { d: next.date } }]
        else if (until !== null) out.line = ['suActiveUntil', { date: { d: until } }]
        out.buttons = change('main').concat([budget])
      }
      if (s.actions.manage_card) {
        const card = view.card !== undefined && view.card !== null ? view.card : null
        const last = view.invoice !== undefined && view.invoice !== null ? view.invoice : null
        const brand = card !== null && card.brand !== null ? card.brand.charAt(0).toUpperCase() + card.brand.slice(1) : { k: 'suCardWord' }
        out.rows.push({ id: 'card', title: ['suCard', {}], text: card !== null ? ['suCardNumber', { brand, last4: card.last4 }] : null, button: ['suEdit', {}] })
        out.rows.push({ id: 'invoices', title: ['suInvoices', {}], text: last !== null ? ['suLastInvoice', { amount: { m: last.amount, c: last.currency }, date: { d: last.created } }] : null, button: ['suSee', {}] })
      }
      if (s.actions.stop && s.state !== 'stopping') out.rows.push({ id: 'stop', title: ['suStopRow', {}], text: s.state === 'active' ? ['suStopRowSub', { name }] : null, button: ['suStop', {}] })
      return out
    }
    /** What stopping does, said before the red button. After a refused payment it ends at once. */
    const subStopWords = (s) => {
      const name = s.name !== null ? s.name : { k: 'suPlanWord' }
      const until = s.next_payment !== null ? s.next_payment.date : s.period_end
      const kept = [['suStopKeepBudget', {}], ['suStopComputer', {}]]
      const points = s.state === 'payment_failed'
        ? [['suStopNowEnds', {}], ['suStopNowFree', {}], ['suStopNowInvoice', {}]].concat(kept)
        : [['suStopNoPay', {}], until !== null ? ['suStopKeepUntil', { name, date: { d: until } }] : ['suStopKeep', { name }], ['suStopThenFree', {}]].concat(kept)
      return { title: ['suStopAsk', { name }], points, keep: ['suKeep', { name }] }
    }
    // </subscription-words>
    // <pay-words>
    // Offers, payment and top-up (pay.mjs, mock-up v6): what each screen says and offers, from the host's answers. Pure. As in <subscription-words>, a sentence is [key, blanks]; a
    // blank is a word, { m, c } money, { d } a date, { y } a date with its year, { n } a number, or { k } another sentence. Every price and budget comes from the server's offers:
    // none is written here, and nothing but money is ever counted.
    const PAY_ERRORS = {
      network: 'paErrNetwork', unsupported: 'paErrUnsupported', billing_disabled: 'paErrDisabled', forbidden: 'paErrForbidden', rate_limited: 'paErrRate', provider: 'paErrProvider',
      session_ended: 'paErrEnded', not_connected: 'paErrEnded', no_personal_space: 'paErrNoSpace', subscription_exists: 'paErrSubscribed', currency_locked: 'paErrCurrency',
      topup_not_usable: 'paErrNoTopup', refused: 'paErrRefused', not_found: 'paErrRefused', managed_on_web: 'paErrTeam',
    }
    const payErrorKey = (res) => { const error = res !== null && res !== undefined ? String(res.error) : 'network'; return Object.prototype.hasOwnProperty.call(PAY_ERRORS, error) ? PAY_ERRORS[error] : 'paErrFailed' }
    /** The short line under a level's name, for the levels the app has words for. */
    const PAY_TAGLINES = { starter: 'paTagStarter', solo: 'paTagPlus', studio: 'paTagPro' }
    const PAY_CHIPS = [10, 25, 50, 100]
    const payCents = (v) => Math.round(Number(v) * 100)
    const payMoney = (cents, currency) => ({ m: (cents / 100).toFixed(2), c: currency })
    const payUsd = (v) => ({ m: v, c: 'USD' })
    const payName = (names, language) => (names[language] !== undefined ? names[language] : names.en)
    // Every budget of a level, the four pots or the one pool of Max: what the server sends, nothing left out (owner, 2026-12-10: the app said 18 dollars for Plus, the server 19).
    const payIncluded = (b) => Object.keys(b).reduce((sum, k) => sum + payCents(b[k]), 0)
    /** The words of a level's split: one pool, or the pots (Telephony when the server sends it). `key`: paSplit or paOrderSplit. */
    const payBudgetWords = (b, key) => {
      if (b.all !== undefined) return key === 'paOrderSplit' ? ['paOrderPool', { total: payUsd(b.all) }] : ['paPool', {}]
      const words = { models: payUsd(b.models), cloud: payUsd(b.cloud), apps: payUsd(b.connectors) }
      return b.telephony !== undefined ? [key === 'paOrderSplit' ? 'paOrderSplitTel' : 'paSplitTel', Object.assign(words, { tel: payUsd(b.telephony) })] : [key, words]
    }
    /** A level of Max. Its four sizes are one card with a size picker, as on the website. Told by its key: every level has one budget now. */
    const payPooled = (l) => /^max(-|$)/.test(l.key)
    /** The currencies something is sold in, the euro and the dollar first. */
    const payCurrencies = (offers) => {
      const all = new Set()
      if (offers.individual !== null) for (const l of offers.individual.levels) for (const c of Object.keys(l.prices)) all.add(c)
      if (offers.topup !== null) for (const c of Object.keys(offers.topup.prices)) all.add(c)
      const rank = (c) => (c === 'EUR' ? 0 : (c === 'USD' ? 1 : 2))
      return Array.from(all).sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1))
    }
    /** The currency shown: the one the account already pays in, else the person's choice, else the preferred one, else the first sold. `other`: the one they may switch to. */
    const payCurrency = (offers, sub, chosen, preferred) => {
      const sold = payCurrencies(offers)
      const held = sub !== null && sub !== undefined && sold.indexOf(sub.currency) >= 0 ? sub.currency : null
      const currency = held !== null ? held : (sold.indexOf(chosen) >= 0 ? chosen : (sold.indexOf(preferred) >= 0 ? preferred : (sold[0] || null)))
      return { currency, other: held !== null ? null : (sold.filter((c) => c !== currency)[0] || null) }
    }
    /** Who is looking: signed out, on Free, with a subscription of the website, with one bought elsewhere, with a refused payment, or unknown (it could not be read). */
    const payWho = (signedIn, sub) => {
      if (signedIn !== true) return 'out'
      if (sub === null || sub === undefined) return 'unknown'
      if (sub.state === 'none') return 'free'
      if (sub.managed_by === 'app_store' || sub.managed_by === 'google_play' || sub.managed_by === 'owner') return 'elsewhere'
      return sub.state === 'payment_failed' ? 'failed' : 'web'
    }
    /** The amounts of budget offered as buttons, within the server's bounds. */
    const payChips = (topup, how) => {
      const fits = PAY_CHIPS.slice(0, how).filter((n) => n >= topup.min && n <= topup.max)
      return fits.length > 0 ? fits : [topup.min]
    }
    const payDefaultChip = (chips) => (chips.indexOf(25) >= 0 ? 25 : chips[0])
    const payRate = (topup, currency) => {
      const words = { price: payMoney(payCents(topup.prices[currency].once), currency), budget: payUsd(topup.budget) }
      return topup.months !== null ? ['paRateMonths', Object.assign({ months: { n: topup.months } }, words)] : ['paRate', words]
    }
    const payTax = (basis) => (basis === 'inclusive' ? ['paTaxIn', {}] : (basis === 'exclusive' ? ['paTaxOut', {}] : null))
    /** One level's card. */
    const payLevelCard = (offers, level, i, first, view) => {
      const { who, sub, currency, interval, language } = view
      const name = payName(level.names, language)
      const each = payCents(level.prices[currency][interval])
      const year = interval === 'year' ? payMoney(each * offers.months_in_year, currency) : null
      const budgets = level.budgets
      const features = [{ line: ['paBudget', { total: payMoney(payIncluded(budgets), 'USD') }], note: payBudgetWords(budgets, 'paSplit') }]
      if (i === 0) {
        if (level.features.indexOf('computers') >= 0) features.push({ line: ['paComputer', {}], note: null })
        features.push({ line: ['paLimits', {}], note: null })
      } else {
        // How much more budget than the first level, said as a round number when it is near one.
        const ratio = payIncluded(budgets) / payIncluded(first.budgets)
        const times = Math.abs(ratio - Math.round(ratio)) <= 0.15 ? Math.round(ratio) : Math.round(ratio * 10) / 10
        // Over a first level that only tries the product (Starter), a huge multiple says nothing: the budget itself is on the line above.
        if (times >= 1.4 && times <= 10) features.push({ line: ['paTimes', { times: { n: times } }], note: null })
        if (first.features.every((f) => level.features.indexOf(f) >= 0)) features.push({ line: ['paAllOf', { name: payName(first.names, language) }], note: null })
      }
      const here = (who === 'web' || who === 'failed' || who === 'elsewhere') && sub.level_key === level.key && (sub.plan_key === null || sub.plan_key === offers.individual.key)
      const mine = here && (sub.interval === null || sub.interval === interval)
      const tone = i === 0 && who !== 'web' ? 'main' : 'line' // a person who has a plan is not pushed to the smallest one
      let button
      if (mine) button = { id: 'current', tone: 'plain', label: ['paCurrent', {}], disabled: true }
      else if (who === 'web') button = { id: 'change', tone, label: here ? [interval === 'year' ? 'paDoYear' : 'paDoMonth', {}] : ['paDoLevel', { name }], disabled: sub.actions.change !== true }
      else button = { id: 'buy', tone, label: year !== null ? ['paChooseYear', { name, total: year }] : ['paChoose', { name }], disabled: offers.sells !== true || who === 'failed' || who === 'elsewhere' }
      return {
        id: level.key, free: false, first: i === 0, current: mine, name: ['paValue', { value: name }], tagline: PAY_TAGLINES[level.key] !== undefined ? [PAY_TAGLINES[level.key], {}] : (payPooled(level) ? ['paTagMax', {}] : null),
        price: payMoney(each, currency), per: ['paPerMonth', {}], charged: year !== null ? ['paOnceAYear', { total: year }] : ['paEachMonth', {}], features, button,
      }
    }
    /** The Free card: what an account with no subscription has. */
    const payFreeCard = (free, who, currency) => {
      const has = (key) => free.features.indexOf(key) >= 0
      const features = []
      if (has('byok')) features.push({ line: ['paFreeKey', {}], note: null })
      if (free.welcome !== null) features.push({ line: ['paFreeGift', { amount: payUsd(free.welcome.amount) }], note: free.welcome.days !== null ? ['paFreeGiftNote', { days: { n: free.welcome.days } }] : null })
      if (has('remote')) features.push({ line: ['paFreePhone', {}], note: null })
      const button = who === 'out' ? { id: 'start', tone: 'plain', label: ['paFreeStart', {}], disabled: false } : (who === 'free' ? { id: 'current', tone: 'plain', label: ['paCurrent', {}], disabled: true } : null)
      return { id: 'free', free: true, first: false, current: who === 'free', name: ['paFree', {}], tagline: ['paFreeTag', {}], price: payMoney(0, currency), per: null, charged: null, features, button }
    }
    /** On a narrow screen the Free card is one line. */
    const payFreeLine = (free, who) => {
      if (free === null || (who !== 'free' && who !== 'out')) return null
      const gift = free.welcome
      if (gift !== null && gift.days !== null) return [who === 'free' ? 'paFreeNow' : 'paFreeAlso', { amount: payUsd(gift.amount), days: { n: gift.days } }]
      return who === 'free' ? ['paFreeNowPlain', {}] : null
    }
    /** The offers screen. `signedIn`, `sub` (the host's subscription view, or null) and `choice`: { interval, currency, amount }. */
    const payOffers = (offers, signedIn, sub, choice, language, preferred) => {
      const who = payWho(signedIn, sub)
      const money = payCurrency(offers, who === 'out' ? null : sub, choice.currency, preferred)
      const currency = money.currency
      const levels = offers.individual !== null ? offers.individual.levels : []
      const intervals = ['month', 'year'].filter((iv) => levels.some((l) => l.prices[currency] !== undefined && l.prices[currency][iv] !== undefined))
      const interval = intervals.indexOf(choice.interval) >= 0 ? choice.interval : (intervals[0] || 'month')
      const savings = levels.map((l) => { const p = l.prices[currency]; return p !== undefined && p.year !== undefined && p.month !== undefined ? Math.floor((1 - Number(p.year) / Number(p.month)) * 100 + 1e-6) : null })
      // The smallest saving of all the levels: what the badge promises holds for each of them.
      const saving = savings.length > 0 && savings.every((x) => x !== null && x > 0) ? Math.min.apply(null, savings) : null
      const sold = levels.filter((l) => l.prices[currency] !== undefined && l.prices[currency][interval] !== undefined)
      // The sizes of Max are one card: the size picked (the one the account holds, else the person's choice, else the smallest).
      const pools = sold.filter(payPooled)
      const heldPool = who !== 'out' && sub !== null && sub !== undefined ? pools.filter((l) => l.key === sub.level_key)[0] : undefined
      const pool = pools.filter((l) => l.key === choice.pool)[0] || heldPool || pools[0]
      const shown = sold.filter((l) => !payPooled(l) || l === pool)
      const view = { who, sub, currency, interval, language }
      const cards = (offers.free !== null ? [payFreeCard(offers.free, who, currency)] : []).concat(shown.map((l, i) => {
        const card = payLevelCard(offers, l, i, shown[0], view)
        if (payPooled(l) && pools.length > 1) card.sizes = pools.map((p) => ({ key: p.key, budget: payUsd(p.budgets.all), on: p === l }))
        return card
      }))
      let notice = null
      if (offers.sells !== true) notice = { line: ['paNoSale', {}], mine: false }
      else if (who === 'failed') notice = { line: ['paPastDue', {}], mine: true }
      else if (who === 'elsewhere') notice = { line: [sub.managed_by === 'app_store' ? 'paBoughtApple' : (sub.managed_by === 'google_play' ? 'paBoughtGoogle' : 'paGranted'), {}], mine: true }
      const topup = offers.topup
      let more = null
      if (topup !== null && offers.sells === true && topup.prices[currency] !== undefined) {
        // Under the levels, the smallest amount is the one picked (mock-up screen 8); the top-up screen starts on 25.
        const chips = payChips(topup, 3)
        const amount = chips.indexOf(choice.amount) >= 0 ? choice.amount : chips[0]
        more = { rate: payRate(topup, currency), amount, chips: chips.map((n) => ({ n, price: payMoney(payCents(topup.prices[currency].once) * n, currency), on: n === amount })) }
      }
      return { who, currency, other: money.other, interval, intervals, saving, cards, notice, freeLine: payFreeLine(offers.free, who), more, selling: shown.length > 0, tax: payTax(offers.tax_basis) }
    }
    /** The top-up screen. `choice`: { currency, amount, custom } (custom: what the person typed). Null when nothing of the kind is sold. */
    const payTopup = (offers, signedIn, sub, choice, preferred) => {
      const who = payWho(signedIn, sub)
      const money = payCurrency(offers, who === 'out' ? null : sub, choice.currency, preferred)
      const topup = offers.topup
      if (topup === null || offers.sells !== true || topup.prices[money.currency] === undefined) return null
      const unit = payCents(topup.prices[money.currency].once)
      const chips = payChips(topup, 4)
      // Spaces and thousands marks are how people write « 2 000 »; anything else is not a whole number.
      const typed = String(choice.custom === undefined ? '' : choice.custom).replace(/[\s']/g, '')
      const picked = chips.indexOf(choice.amount) >= 0 ? choice.amount : payDefaultChip(chips)
      const asked = /^\d{1,6}$/.test(typed) ? Number(typed) : null
      const quantity = typed === '' ? picked : (asked !== null && asked >= topup.min && asked <= topup.max ? asked : null)
      return {
        who, currency: money.currency, other: money.other, quantity, bad: typed !== '' && quantity === null, bounds: { min: { n: topup.min }, max: { n: topup.max } },
        chips: chips.map((n) => ({ n, price: payMoney(unit * n, money.currency), on: typed === '' && n === picked })),
        text: ['paTopText', { price: payMoney(unit, money.currency), budget: payUsd(topup.budget) }],
        // An account with no subscription has no plan to use up first.
        when: [who === 'free' || who === 'out' ? 'paTopNow' : 'paTopWhen', {}], valid: topup.months !== null ? ['paTopValid', { months: { n: topup.months } }] : null,
        total: quantity !== null ? payMoney(unit * quantity, money.currency) : null,
      }
    }
    /** What is being bought: the body for the host, and what is kept while its payment page is open (never its address). `what`: { level } or { quantity }. Null when the offers do
     *  not sell it. */
    const payOrderFor = (offers, what, currency, interval, language) => {
      if (what.level !== undefined) {
        const l = offers.individual !== null ? offers.individual.levels.filter((x) => x.key === what.level)[0] : undefined
        if (l === undefined || l.prices[currency] === undefined || l.prices[currency][interval] === undefined) return null
        const each = payCents(l.prices[currency][interval])
        return {
          body: { plan: offers.individual.key, component: l.key, quantity: 1, currency, interval },
          order: { kind: 'subscription', name: payName(l.names, language), currency, interval, charged: ((interval === 'year' ? each * offers.months_in_year : each) / 100).toFixed(2), budgets: l.budgets },
        }
      }
      const topup = offers.topup
      if (topup === null || topup.prices[currency] === undefined || !Number.isInteger(what.quantity)) return null
      return {
        body: { plan: topup.key, quantity: what.quantity, currency },
        order: { kind: 'topup', currency, charged: (payCents(topup.prices[currency].once) * what.quantity / 100).toFixed(2), budget: (payCents(topup.budget) * what.quantity / 100).toFixed(2) },
      }
    }
    /** The box of the waiting screen: what is about to be paid. */
    const payOrderWords = (o) => {
      const price = { m: o.charged, c: o.currency }
      if (o.kind === 'topup') return { title: ['paOrderTopup', { budget: payUsd(o.budget), price }], line: ['paOrderOnce', {}] }
      return {
        title: [o.interval === 'year' ? 'paOrderYear' : 'paOrderMonth', { name: o.name, price }],
        line: payBudgetWords(o.budgets, 'paOrderSplit'),
      }
    }
    /** The success screen: the order (null when it is not known any more), the server's answer about its payment page, and the subscription as it now is (null while unread). */
    const payDone = (order, paid, sub) => {
      if (paid.kind === 'topup') {
        const bought = paid.topup
        const rows = []
        if (bought !== null) {
          rows.push({ id: 'paid', name: ['paRowPaid', {}], value: ['paValue', { value: { m: bought.paid, c: bought.currency } }] })
          if (bought.expires_at !== null) rows.push({ id: 'until', name: ['paRowUntil', {}], value: ['paValue', { value: { y: bought.expires_at } }] })
        }
        return {
          title: bought !== null && bought.added !== null ? ['paDoneTopup', { amount: payUsd(bought.added) }] : ['paDoneTopupPlain', {}], rows,
          note: [sub !== null && sub !== undefined && sub.state === 'none' ? 'paTopNow' : 'paTopWhen', {}],
        }
      }
      const rows = []
      if (order !== null && order.budgets !== undefined && order.budgets !== null) {
        const b = order.budgets
        rows.push({ id: 'budget', name: ['paRowEachMonth', {}], value: ['paOfBudget', { total: payMoney(payIncluded(b), 'USD') }] })
        for (const [id, key, v] of [['models', 'paRowModels', b.models], ['cloud', 'paRowCloud', b.cloud], ['apps', 'paRowApps', b.connectors], ['tel', 'paRowTel', b.telephony]]) if (v !== undefined) rows.push({ id, name: [key, {}], value: ['paValue', { value: payUsd(v) }] })
      }
      const next = sub !== null && sub !== undefined ? sub.next_payment : null
      if (next !== null && next !== undefined && next.amount !== null && next.currency !== null) rows.push({ id: 'next', name: ['paRowNext', {}], value: ['paOnDate', { price: { m: next.amount, c: next.currency }, date: { d: next.date } }] })
      const name = order !== null && typeof order.name === 'string' ? order.name : (sub !== null && sub !== undefined && sub.name !== null ? sub.name : null)
      // A change scheduled for the end of the period: what it will be, and when; nothing is in force yet.
      if (paid.kind === 'change' && order !== null && typeof order.effective_at === 'string' && name !== null) return { title: ['paDoneLater', { name, date: { d: order.effective_at } }], rows: [], note: null }
      return { title: name !== null ? [paid.kind === 'change' ? 'paDoneChange' : 'paDoneSub', { name }] : ['paDoneSubPlain', {}], rows, note: null }
    }
    /** The payment whose page is open, kept in this browser so that coming back shows it instead of selling it a second time. A day at most. */
    const PAY_STORE = 'kybernos-cloud.payment'
    const payRead = (store, now) => {
      try {
        const p = JSON.parse(store.getItem(PAY_STORE))
        const sound = p !== null && typeof p === 'object' && typeof p.session_id === 'string' && /^[A-Za-z0-9_-]{1,210}$/.test(p.session_id) && Number.isFinite(p.at) && now - p.at < 86400000 && p.at - now < 600000
          && typeof p.charged === 'string' && typeof p.currency === 'string' && (p.kind === 'topup' ? typeof p.budget === 'string' : p.kind === 'subscription' && p.budgets !== null && typeof p.budgets === 'object')
        return sound ? p : null
      } catch (e) { return null }
    }
    const payWrite = (store, pending) => { try { if (pending === null) store.removeItem(PAY_STORE); else store.setItem(PAY_STORE, JSON.stringify(pending)) } catch (e) { /* no storage: the page still holds it */ } }
    /** Until when the page asks by itself: a little past the end of the payment page. */
    const payAsksUntil = (pending) => { const end = typeof pending.expires_at === 'string' ? Date.parse(pending.expires_at) : NaN; return (Number.isFinite(end) ? end : pending.at + 35 * 60000) + 120000 }
    // </pay-words>
    // <change-words>
    // A change of level or of rhythm (pay.mjs, contract § 3): the question asked before the card is touched, and what a refusal says. Pure, same sentences as <pay-words>.
    const payCardTail = (card) => (card !== null && card !== undefined && typeof card.last4 === 'string' ? card.last4 : null)
    /**
     * What a level card's button asks the server to preview. A move UP is always offered now, whatever tab is shown (owner, 2026-12-09): a yearly plan that picks a higher level
     * on the Monthly tab is offered that level yearly, charged now, and the question says the billing stays yearly (`kept`). Anything else asks for the tab's interval.
     */
    const payChangeAsk = (offers, sub, level, interval) => {
      const keys = offers.individual !== null ? offers.individual.levels.map((l) => l.key) : []
      const up = keys.indexOf(level) > keys.indexOf(sub.level_key) && keys.indexOf(sub.level_key) >= 0
      const kept = up && sub.interval === 'year' && interval === 'month'
      return { body: { component: level, interval: kept ? 'year' : interval }, kept }
    }
    /** The question of a previewed change. `card`: the saved card, or null when it is not known. `kept`: a move up asked on the Monthly tab, offered on the yearly plan. */
    const payChange = (preview, card, kept) => {
      const { from, to, currency, rule } = preview
      const sameLevel = from.component === to.component
      const price = { m: preview.next_payment !== null && preview.next_payment.amount !== null ? preview.next_payment.amount : to.price, c: currency }
      const budgets = to.budgets !== null
        ? { id: 'budgets', name: ['paRowEachMonth', {}], value: payBudgetWords(to.budgets, 'paSplit') }
        : null
      const title = sameLevel ? [to.interval === 'year' ? 'paAskYear' : 'paAskMonth', { name: to.name }] : ['paAskLevel', { name: to.name }]
      const stops = preview.ends_at !== null ? ['paAskStops', { date: { d: preview.ends_at } }] : null
      const keep = sameLevel ? [from.interval === 'year' ? 'paKeepYear' : 'paKeepMonth', {}] : ['paKeep', { name: from.name }]
      // Yearly to monthly from a server that cannot schedule it yet: said plainly, and nothing to do but keep (never « stop » as the only way out).
      if (rule === 'at_renewal') {
        const until = preview.ends_at !== null ? preview.ends_at : (preview.next_payment !== null ? preview.next_payment.date : null)
        const notes = preview.ends_at !== null
          ? [['paRenewalStopping', { date: { d: preview.ends_at } }]]
          : [until !== null ? ['paRenewalOn', { date: { d: until } }] : ['paRenewal', {}]]
        return { rule, title, rows: [], notes, minor: false, main: { id: 'keep', label: keep }, other: null }
      }
      const word = sameLevel ? [to.interval === 'year' ? 'paDoYear' : 'paDoMonth', {}] : ['paDoLevel', { name: to.name }]
      if (preview.can_apply !== true) return { rule, title, rows: [], notes: [['paChangeNotNow', {}]], minor: false, main: { id: 'keep', label: keep }, other: null }
      // A move down, or yearly to monthly: what is paid for is kept until the end of its period, then the change applies; nothing is charged or refunded.
      if (rule === 'at_period_end') {
        const at = preview.effective_at !== null ? preview.effective_at : (preview.next_payment !== null ? preview.next_payment.date : null)
        const date = { d: at }
        const rows = [{ id: 'from', name: at !== null ? ['paRowFrom', { date }] : ['paRowThen', {}], value: [to.interval === 'year' ? 'paEachYear' : 'paEachMonthPrice', { price: { m: to.price, c: currency } }] }]
        if (budgets !== null) rows.push(budgets)
        // A plan that stops cannot be given what comes after: it is resumed first, on the subscription page.
        if (preview.ends_at !== null) return { rule, title, rows, notes: [['paLaterStopping', { date: { d: preview.ends_at } }]], minor: false, main: { id: 'keep', label: keep }, other: { id: 'look', label: ['paChLook', {}] } }
        const note = at === null ? ['paLaterPlain', {}] : (sameLevel ? ['paLaterMonthly', { date }] : ['paLaterLevel', { name: from.name, date }])
        return { rule, title, rows, notes: [note], minor: false, main: { id: 'keep', label: keep }, other: { id: 'apply', label: at !== null ? ['paDoLater', { date }] : word } }
      }
      if (rule === 'no_refund') {
        const rows = [{ id: 'now', name: ['paRowNow', {}], value: [to.interval === 'year' ? 'paEachYear' : 'paEachMonthPrice', { price: { m: to.price, c: currency } }] }]
        if (budgets !== null) rows.push(budgets)
        // Going down: staying is the red button (mock-up screen 32).
        return { rule, title, rows, notes: [['paNoRefund', { name: from.name }]].concat(stops !== null ? [stops] : []), minor: false, main: { id: 'keep', label: keep }, other: { id: 'apply', label: word } }
      }
      const charge = { m: preview.charge_now, c: currency }
      const last4 = payCardTail(card)
      const rows = [{ id: 'today', name: ['paRowToday', {}], value: last4 !== null ? ['paOnCard', { price: charge, last4 }] : ['paValue', { value: charge }] },
        { id: 'then', name: ['paRowThen', {}], value: [to.interval === 'year' ? 'paEveryYear' : 'paEveryMonth', { price }] }]
      if (budgets !== null) rows.push(budgets)
      const free = !(Number(preview.charge_now) > 0)
      return {
        rule, title, rows, notes: (kept === true && to.interval === 'year' ? [['paKeptYear', {}]] : []).concat(stops !== null ? [stops] : []), minor: !free,
        main: { id: 'apply', label: free ? word : [sameLevel ? (to.interval === 'year' ? 'paPayYear' : 'paPayMonth') : 'paPayLevel', { price: charge, name: to.name }] },
        other: { id: 'keep', label: keep },
      }
    }
    /** What a refused (or unanswered) change says. `applying`: the card had already been asked to pay when it failed. `act` is the one thing offered. */
    const PAY_CHANGE_ERRORS = {
      no_subscription: ['paChNone', 'reload'], not_billed_here: ['paChElsewhere', 'reload'], payment_past_due: ['paChPastDue', 'card'], no_change: ['paChSame', 'reload'],
      change_in_progress: ['paChBusy', 'retry'], payment_declined: ['paChDeclined', 'card'], payment_authentication_required: ['paChBank', 'card'],
      session_ended: ['paErrEnded', null], not_connected: ['paErrEnded', null], rate_limited: ['paErrRate', 'retry'], forbidden: ['paErrForbidden', null],
      billing_disabled: ['paChUnsupported', 'web'], not_found: ['paChUnsupported', 'web'], refused: ['paChRefused', 'web'], managed_on_web: ['paErrTeam', 'web'],
      interval_change_at_renewal: ['paRenewal', 'look'], subscription_stopping: ['paChStopping', 'look'], preview_expired: ['paRecalc', 'retry'], price_changed: ['paRecalc', 'retry'],
      // A code typed with a change of plan: « Retry » asks again without it.
      promotion_code_invalid: ['paCodeInvalid', 'retry'],
    }
    const payChangeError = (res, applying) => {
      const error = res !== null && res !== undefined ? String(res.error) : 'network'
      if (Object.prototype.hasOwnProperty.call(PAY_CHANGE_ERRORS, error)) { const [key, act] = PAY_CHANGE_ERRORS[error]; return { text: [key, {}], act } }
      // No answer, or the payment provider's: after the button, nothing says that nothing happened (contract § 2).
      if (applying === true) return { text: ['paChUnknown', {}], act: 'look' }
      return { text: ['paChPreviewFailed', {}], act: 'retry' }
    }
    // </change-words>
    // <budget-words>
    // What is left of a person's own budgets (contract § 5), as the alert above the composer and the menu's line say it. Pure; sentences as in <pay-words>.
    // A Free account is `billed: true` with budgets of nothing (« 100 % used »): what it has left is read from `welcome` and `added`, never from a share.
    const BUDGET_LOW_SHARE = 0.2
    const budgetModels = (budgets) => (budgets !== null && budgets !== undefined && budgets.billed === true ? budgets.pots.filter((p) => p.key === 'models')[0] || null : null)
    const budgetPot = (budgets, key) => budgets.pots.filter((p) => p.key === key)[0] || null
    /** No plan budget at all: Free, where only the welcome or the added budget pays. */
    const budgetFree = (models) => models.month !== null && !(Number(models.month.limit) > 0)
    const budgetUsd = (cents) => ({ m: (cents / 100).toFixed(2), c: 'USD' })
    /** The welcome budget that can still be spent, in cents. */
    const budgetGift = (budgets, now) => (budgets.welcome !== null && (budgets.welcome.expires_at === null || subAhead(budgets.welcome.expires_at, now)) ? subCents(budgets.welcome.remaining) : 0)
    /** The money the person added that is left, in cents: `added` counts the welcome budget too. */
    const budgetMoney = (budgets, now) => Math.max(0, (budgets.added !== null ? subCents(budgets.added.remaining) : 0) - budgetGift(budgets, now))
    /**
     * The alert above the composer, or null. `view`: the host's answer (`budgets`, `level` the person's level key or null, `up` the next level's name or null,
     * `topup` the smallest top-up { price, currency } or null); `dismissed`: the welcome budget « Later » was answered for.
     */
    const budgetAlert = (view, now, dismissed) => {
      const models = view !== null && view !== undefined ? budgetModels(view.budgets) : null
      if (models === null) return null
      const budgets = view.budgets
      const free = budgetFree(models)
      const add = (tone) => (models.topup_helps === true && view.topup !== null ? { id: 'topup', tone, label: ['bgAdd', { price: { m: view.topup.price, c: view.topup.currency } }] } : null)
      const up = (tone) => (!free && view.up !== null ? { id: 'plans', tone, level: view.up.key, label: ['paDoLevel', { name: view.up.name }] } : null)
      const key = { id: 'key', tone: 'plain', label: ['bgKey', {}] }
      const list = (items) => items.filter((x) => x !== null)
      if (free) {
        if (models.state === 'exhausted') {
          const gift = budgets.welcome !== null
          const actions = list([{ id: 'plans', tone: 'main', label: ['menuPlanCta', {}] }, add('plain')])
          return { kind: 'over', tone: 'plain', title: [gift ? 'bgGiftOver' : 'bgNone', {}], text: ['bgOverText', {}], actions, link: key }
        }
        const left = budgetGift(budgets, now)
        const granted = budgets.welcome !== null ? subCents(budgets.welcome.granted) : 0
        // Only the welcome budget is running low: a person who bought budget has more than it.
        if (left > 0 && granted > 0 && left < granted * BUDGET_LOW_SHARE && budgetMoney(budgets, now) === 0) {
          const id = String(budgets.welcome.expires_at)
          if (dismissed === id) return null
          return { kind: 'low', tone: 'warn', title: ['bgLowPct', { pct: { n: shareSaid(granted - left, granted) } }], text: ['bgLowText', {}], actions: [{ id: 'plans', tone: 'main', label: ['menuPlanCta', {}] }, { id: 'later', tone: 'plain', label: ['bgLater', {}], dismiss: id }], link: null }
        }
        return null
      }
      const back = subAhead(models.returns_at, now) ? models.returns_at : null
      if (models.state === 'paused') {
        const actions = list([add('plain'), up('plain'), key])
        const today = back !== null && new Date(back).toDateString() === new Date(now).toDateString()
        const text = back === null ? ['bgPausedText', {}] : (today ? ['bgPausedAt', { time: { h: back } }] : ['bgPausedUntil', { date: { t: back } }])
        return { kind: 'paused', tone: 'warn', title: ['bgPaused', {}], text, actions, link: null }
      }
      if (models.state !== 'exhausted') return null
      const others = ['cloud', 'connectors'].filter((k) => { const p = budgetPot(budgets, k); return p !== null && (p.state === 'ok' || p.state === 'added') })
      const rest = others.length === 2 ? ['bgRestBoth', {}] : (others[0] === 'cloud' ? ['bgRestCloud', {}] : (others[0] === 'connectors' ? ['bgRestApps', {}] : null))
      const first = add('main')
      const second = up(first === null ? 'main' : 'plain')
      const actions = list([first, second])
      return { kind: 'out', tone: 'bad', title: ['bgOut', {}], text: back !== null ? ['bgOutBack', { date: { d: back } }] : ['bgOutText', {}], rest, actions: actions.length > 0 ? actions : [key], link: null }
    }
    /** What `budgetAlert` reads, from the budgets and, once they were read, the offers and the subscription (the host's answers, or null): the smallest top-up on sale, and the
     *  next level up for a subscriber who may change here. */
    const budgetView = (budgets, offers, sub, language, preferred) => {
      let up = null
      let topup = null
      if (offers !== null && offers.sells === true) {
        const currency = payCurrency(offers, sub, null, preferred).currency
        const pack = offers.topup
        if (pack !== null && pack.prices[currency] !== undefined) topup = { price: (payCents(pack.prices[currency].once) * pack.min / 100).toFixed(2), currency }
        if (sub !== null && sub.managed_by === 'web' && sub.actions.change === true && offers.individual !== null) {
          const levels = offers.individual.levels
          const at = levels.map((l) => l.key).indexOf(sub.level_key)
          if (at >= 0 && levels[at + 1] !== undefined) up = { key: levels[at + 1].key, name: payName(levels[at + 1].names, language) }
        }
      }
      return { budgets, up, topup }
    }
    /** The menu's line under the plan: the share used of the budget that pays, or the added money left, in dollars. Null when the account has no budgets, or there
     *  is nothing to divide by. */
    const budgetLine = (view, now) => {
      const models = view !== null && view !== undefined ? budgetModels(view.budgets) : null
      if (models === null) return null
      const budgets = view.budgets
      const gift = budgetGift(budgets, now)
      const money = budgetMoney(budgets, now)
      const added = () => ['bgLineAdded', { left: budgetUsd(money) }]
      // The welcome budget as a share of what was given; once nothing of it can be spent (used, or run out) it is only « used up ».
      const welcome = () => {
        if (gift <= 0) return ['bgLineGiftOver', {}]
        const granted = subCents(budgets.welcome.granted)
        const used = shareSaid(granted - gift, granted)
        return used === null ? null : ['bgLineGiftPct', { pct: { n: used } }]
      }
      if (budgetFree(models)) return money > 0 || budgets.welcome === null ? added() : welcome()
      // A subscriber paying past the month: with added money, or with the welcome budget when there is nothing else.
      if (models.state === 'added') return gift > 0 && money === 0 ? welcome() : added()
      const used = models.month === null ? null : shareSaid(models.month.spent, models.month.limit)
      return used === null ? null : ['bgLineAiPct', { pct: { n: used } }]
    }
    // </budget-words>

    /** Local base path of the host half's routes (same computation as kybernos-plugin). */
    const apiBase = () => {
      try { return new URL('kybernos-cloud', document.baseURI).pathname.replace(/\/$/, '') } catch (e) { return '/kybernos-cloud' }
    }

    /** The language Kybernos shows, as a language tag (« kybernos » is the French of the shell): the server writes its e-mails in it, not in the browser's. */
    const pageLanguage = () => {
      try { const l = String(window.__KB_LANG_RESOLVE__()); return l === 'kybernos' ? 'fr' : (/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/.test(l) ? l : null) } catch (e) { return null }
    }
    const callLocal = async (path, method, payload) => {
      const lang = pageLanguage()
      const res = await fetch(apiBase() + path, {
        method: method === undefined ? 'GET' : method,
        headers: Object.assign({ 'content-type': 'application/json' }, lang === null ? {} : { 'accept-language': lang }),
        body: method === 'POST' ? JSON.stringify(payload === undefined ? {} : payload) : undefined,
      })
      const body = await res.json().catch(() => null)
      if (body === null || typeof body !== 'object') return { ok: false, error: 'reponse illisible' }
      return body
    }
    /** A page of the person's account, in their browser and signed in: the HOST asks the server for the single-use console link and opens it (`open: true`). One call, for the footer and the account pages of Settings. */
    const askAccountPage = (section, workspaceId) => callLocal('/console/link', 'POST', Object.assign({ section: section, open: true }, typeof workspaceId === 'string' ? { workspace_id: workspaceId } : {}))
    /** A host that could not open a browser hands the address back; a popup blocker may swallow it (the call is async), and then the person must know: true when a tab opened.
     *  `noopener` would make window.open answer null even then, hiding a blocked popup from us: it is opened plainly and the link to this page is cut after. */
    const openHandedLink = (url) => {
      let shown = false
      if (typeof url === 'string') { try { const w = window.open(url, '_blank'); shown = w !== null && w !== undefined; if (shown) { try { w.opener = null } catch (e) { /* cross-origin already */ } } } catch (e) { shown = false } }
      return shown
    }

    // <quota-notice-text>
    // DSH answers every refused model call with the same fixed words (« Request quota exhausted »): a window used up, a cap an admin set, a failed payment. This says
    // what stopped the person, when it comes back and how to get more, from the server's facts for the active space. The allowance is always a PERCENTAGE of the window
    // (the server's `used_percent`, relayed by the host as `usage`): never tokens, never dollars. Pure: facts and a translator in, a sentence out.
    // `null` means no fact explains it (the server did not answer, or nothing is used up or close to it): the caller then keeps DSH's own words.
    const quotaFill = (text, values) => String(text).replace(/\{(\w+)\}/g, (m, k) => (values[k] !== undefined ? String(values[k]) : m))
    // A short notice on the page itself (not in a card nor a sheet that may be closed or not drawn: the phone's footer card is not). One at a time, it goes by itself, a tap puts it away. It
    // takes the colours of DSH's toasts and keeps clear of the home bar.
    const pageToast = (text) => {
      const old = document.querySelector('[data-kb="kc-toast"]')
      if (old !== null) old.remove()
      const el = document.createElement('div')
      el.setAttribute('data-kb', 'kc-toast')
      el.setAttribute('role', 'status')
      el.setAttribute('aria-live', 'polite')
      el.textContent = String(text)
      el.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(var(--kb-sab, env(safe-area-inset-bottom, 0px)) + 20px);z-index:2147483000;box-sizing:border-box;max-width:420px;margin:0 auto;padding:12px 16px;border-radius:12px;font:inherit;font-size:14px;line-height:1.4;background:var(--dsw-alias-toast-bg, #2b3445);color:var(--dsw-alias-toast-label, #fff);box-shadow:0 6px 24px rgba(0,0,0,.28)'
      const gone = () => { try { el.remove() } catch (e) { /* gone */ } }
      el.addEventListener('click', gone)
      document.body.appendChild(el)
      window.setTimeout(gone, 7000)
    }
    // A count with its noun: the « 1 » twin of the row (« 1 hour ») when n is 1 and the translator has one, the plural row otherwise.
    const quotaCount = (t, key, n, more) => {
      const one = n === 1 ? t(key + '1') : key + '1'
      return quotaFill(n === 1 && one !== key + '1' ? one : t(key), Object.assign({ n }, more))
    }
    const quotaWindowLabel = (seconds, t) => {
      const n = Number(seconds)
      if (n === 86400) return quotaCount(t, 'quotaHours', 24)
      if (n > 0 && n % 86400 === 0) return quotaCount(t, 'quotaDays', n / 86400)
      if (n > 0 && n % 3600 === 0) return quotaCount(t, 'quotaHours', n / 3600)
      return quotaCount(t, 'quotaMinutes', Math.max(1, Math.round(n / 60)))
    }
    // From this share of a window on, the notice says so even when nothing is used up yet.
    const QUOTA_NEAR_PERCENT = 75
    // The shortest window a balance of credits lifts (a month, as the server counts it).
    const QUOTA_BALANCE_LIFTS_SECONDS = 30 * 86400
    // « in about 3 h »: when a window that is used up has room again, from the server's time. Null when the server gave none (or one already past).
    const quotaWhen = (iso, now, t) => {
      const ms = typeof iso === 'string' ? Date.parse(iso) - now : NaN
      if (!(ms > 0)) return null
      const minutes = Math.ceil(ms / 60000)
      // The local date and time follow, in the person's time zone (owner, 2026-12-11): « in about 3 h (Dec 12, 2:30 PM) ».
      const at = quotaLocalAt(Date.now() + ms)
      const said = minutes < 60 ? quotaFill(t('quotaBackMin'), { n: minutes }) : (Math.round(minutes / 60) < 48 ? quotaFill(t('quotaBackHours'), { n: Math.round(minutes / 60) }) : quotaCount(t, 'quotaBackDays', Math.round(minutes / 1440)))
      return at === '' ? said : said + ' (' + at + ')'
    }
    /** « 12 déc., 14:30 » / « Dec 12, 2:30 PM »: a moment in the page's language and this computer's time zone; empty when the browser cannot say it. */
    const quotaLocalAt = (ms) => {
      try {
        const l = String(document.documentElement.lang || 'en')
        const loc = l.slice(0, 2) === 'fr' ? 'fr-FR' : (l === 'en' ? 'en-US' : l)
        const d = new Date(ms)
        return d.toLocaleDateString(loc, { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString(loc, { hour: /^h2[34]$/.test(new Intl.DateTimeFormat(loc, { hour: 'numeric' }).resolvedOptions().hourCycle || '') ? '2-digit' : 'numeric', minute: '2-digit' })
      } catch (e) { return '' }
    }
    // The windows the host relayed, each with its percent; anything unreadable is left out.
    const quotaWindows = (info) => (Array.isArray(info.usage) ? info.usage : [])
      .filter((w) => w !== null && typeof w === 'object' && (w.kind === 'member' || w.kind === 'pool') && Number.isFinite(w.window_seconds) && Number.isFinite(w.used_percent))
    // The window that turns calls away now. Calls are refused until EVERY used-up window has room again, so the one to name is the one that opens LAST (the later time the
    // server gave, else the longer window), not the one that frees first; on a tie the person's own before the team's pool. The web app and the console name it the same way.
    const quotaOpensAt = (w) => { const at = typeof w.resets_at === 'string' ? Date.parse(w.resets_at) : NaN; return Number.isFinite(at) ? at : 0 }
    const quotaBlocking = (windows) => windows.filter((w) => w.exhausted === true)
      .sort((a, b) => quotaOpensAt(b) - quotaOpensAt(a) || b.window_seconds - a.window_seconds || (a.kind === b.kind ? 0 : a.kind === 'member' ? -1 : 1))[0] || null
    // The window closest to being used up (the longer one on a tie). Null for an empty list.
    const quotaMostUsed = (windows) => windows.slice().sort((a, b) => b.used_percent - a.used_percent || b.window_seconds - a.window_seconds)[0] || null
    // A personal space has the server's own name for it (« My workspace »), which no screen of the web app uses: it is « your plan » here.
    const quotaPaymentText = (name, admin, t, personal = false) => quotaFill(t('quotaPayment'), { name: personal === true ? t('quotaYourPlan') : name }) + (admin ? t('quotaPaymentAdmin') : quotaFill(t('quotaPaymentMember'), { name }))
    // One window in a sentence: « 82% of your 24 hours allowance is used. », and for a used-up one « 100% of your 5 hours allowance is used — it comes back in about 3 h. ».
    // A window of the team's pool is named after the team, a cap an admin set says where it was set.
    const quotaWindowSentence = (w, name, t, now) => {
      const team = w.kind === 'pool'
      const window = quotaWindowLabel(w.window_seconds, t)
      const cap = !team && w.scope === 'team' ? quotaFill(t('quotaCap'), { name }) : ''
      if (w.exhausted !== true) return quotaFill(t(team ? 'quotaNearTeam' : 'quotaNear'), { pct: w.used_percent, window, cap, name })
      // A window with a limit of zero never fills back (a Free space whose credit is spent): saying it « comes back » would promise what does not happen.
      if (w.empty === true && !team) return w.scope === 'team' ? quotaFill(t('quotaNoAllowanceCap'), { name }) : t('quotaNoAllowance')
      const when = quotaWhen(w.resets_at, now, t) || quotaFill(t('quotaBackUnknown'), { window })
      return quotaFill(t(team ? 'quotaUsedUpTeam' : 'quotaUsedUp'), { pct: 100, window, cap, name, when })
    }
    // The server's clock minus this page's, taken when the facts arrive (`server_time` is the server's own stamp on them): a window's `resets_at` is the SERVER's
    // time, and a person's clock can be hours off (measured: three hours ahead turned « about 24 h » into « about 21 h »). Zero when unknown.
    const quotaStamp = (facts) => {
      if (facts === null || facts === undefined || typeof facts !== 'object' || typeof facts.server_time !== 'string') return facts
      const at = Date.parse(facts.server_time)
      return Number.isFinite(at) ? Object.assign({}, facts, { skew_ms: at - Date.now() }) : facts
    }
    const quotaSkew = (info) => (info !== null && info !== undefined && typeof info === 'object' && Number.isFinite(info.skew_ms) ? Math.max(-2592000000, Math.min(2592000000, info.skew_ms)) : 0)
    const quotaNoticeText = (info, t, now = Date.now() + quotaSkew(info), withMore = true) => {
      if (info === null || info === undefined || typeof info !== 'object' || info.ok !== true) return null
      const ws = info.workspace !== null && typeof info.workspace === 'object' ? info.workspace : {}
      const name = typeof ws.name === 'string' && ws.name !== '' ? ws.name : t('quotaWorkspace')
      const admin = ws.role === 'owner' || ws.role === 'admin'
      const shared = ws.personal !== true
      // A team nobody has bought a plan for: every model call is refused and there is no window to read. Say that, and offer the plan page (`label` and `section` are
      // what the notice's button says and opens; without them it is « Open Plan & Credits »).
      if (info.no_plan === true) return { text: quotaFill(t('quotaNoPlan'), { name }) + (admin ? t('quotaNoPlanAdmin') : quotaFill(t('quotaNoPlanMember'), { name })), action: admin, label: 'planChoose', section: 'plan' }
      if (info.payment_blocked === true) return { text: quotaPaymentText(name, admin, t, ws.personal === true), action: admin }
      const windows = quotaWindows(info)
      const out = quotaBlocking(windows)
      // Nothing used up: a gentle word when one window is close to it, nothing at all otherwise (the failing provider is another one).
      const w = out !== null ? out : quotaMostUsed(windows.filter((x) => x.empty !== true && x.used_percent >= QUOTA_NEAR_PERCENT))
      if (w === null) return null
      // How to go on. A balance of credits lifts the 30-day window only: the short ones (5 hours, 24 hours, 7 days) always apply (the terms, 7.2; budget-figures.ts on the server), so
      // a short window never promises credits (recette L2-38, decision DL-02) and says the two things that are true: change the plan (or the cap), or wait.
      const short = w.window_seconds < QUOTA_BALANCE_LIFTS_SECONDS
      const moreKey = shared
        ? (admin ? (short ? 'quotaMoreAdminWait' : 'quotaMoreAdmin') : (short ? 'quotaMoreMemberWait' : 'quotaMoreMember'))
        : (short ? 'quotaMoreSoloWait' : 'quotaMoreSolo')
      const more = out === null || withMore !== true ? '' : quotaFill(t(moreKey), { name })
      return { text: quotaWindowSentence(w, name, t, now) + more, action: !shared || admin }
    }
    // The small meter on the card of the active team: the percent of the window that counts, and the sentence behind it (its title). An owner or admin of a team sees the
    // team's pool, a member and a personal space their own; a window that turns calls away is always the one shown, and a blocked payment reads 100%. Null: nothing to show
    // (unlimited, or the server did not answer).
    const quotaMeterOf = (info, t, now = Date.now() + quotaSkew(info)) => {
      if (info === null || info === undefined || typeof info !== 'object' || info.ok !== true) return null
      const ws = info.workspace !== null && typeof info.workspace === 'object' ? info.workspace : {}
      const name = typeof ws.name === 'string' && ws.name !== '' ? ws.name : t('quotaWorkspace')
      const admin = ws.role === 'owner' || ws.role === 'admin'
      if (info.payment_blocked === true) return { percent: 100, level: 'full', title: quotaPaymentText(name, admin, t, ws.personal === true) }
      // A window of nothing (a limit of zero) has no share to draw: « 100 % » there would say something was used up. The notice and the menu's card say it in words.
      const windows = quotaWindows(info).filter((x) => x.empty !== true)
      const poolFirst = ws.personal !== true && admin
      const pool = windows.filter((x) => x.kind === 'pool')
      const own = windows.filter((x) => x.kind === 'member')
      const preferred = poolFirst ? pool : own
      const w = quotaBlocking(windows) || quotaMostUsed(preferred.length > 0 ? preferred : (poolFirst ? own : pool))
      if (w === null) return null
      // Red only while calls are turned away; 100% of an allowance that a top-up balance lifts still lets them through (amber).
      const level = w.exhausted === true ? 'full' : w.used_percent >= QUOTA_NEAR_PERCENT ? 'near' : 'ok'
      return { percent: w.exhausted === true ? 100 : w.used_percent, level, title: quotaWindowSentence(w, name, t, now) }
    }
    // </quota-notice-text>

    // <teams-menu:begin> the account menu's spaces, the plan card by role, the wait on a switch and the composer cues (test-teams-menu.mjs plays this block with the two above it)
    // Pure: facts and a translator in, a model out. Percent and bars only, never money; a time of return only for a window that IS used up.
    // The menu lists the person's spaces at its top while there are at most INLINE_SPACES_MAX of them (Personal + 2 teams); from one more, the top row stays « Switch team » and opens the full list.
    const INLINE_SPACES_MAX = 3
    const spacesMenuMode = (count) => (Number.isInteger(count) && count >= 1 && count <= INLINE_SPACES_MAX ? 'inline' : 'submenu')
    const spaceIsPersonal = (w) => w !== null && typeof w === 'object' && (w.personal === true || w.name === 'My workspace')
    /** The space a plan is bought for is a team's: an unknown space counts as the person's own. */
    const planSpaceIsTeam = (w) => w !== null && typeof w === 'object' && spaceIsPersonal(w) !== true
    const spaceRoleOf = (w) => (w !== null && typeof w === 'object' && (w.role === 'owner' || w.role === 'admin' || w.role === 'member') ? w.role : null)
    const spaceIsAdmin = (w) => spaceIsPersonal(w) !== true && (spaceRoleOf(w) === 'owner' || spaceRoleOf(w) === 'admin')
    // A team's colour, the same on its tile, in the menu and on the composer's pill: from its id, so it never changes. Personal spaces have none (they stay the neutral tile).
    const SPACE_HUES = ['violet', 'teal', 'amber', 'rose', 'blue', 'green']
    const spaceHue = (w) => {
      if (w === null || typeof w !== 'object' || spaceIsPersonal(w)) return null
      let n = 0
      for (const ch of String(typeof w.id === 'string' ? w.id : (typeof w.name === 'string' ? w.name : ''))) n = (n * 31 + ch.charCodeAt(0)) >>> 0
      return SPACE_HUES[n % SPACE_HUES.length]
    }
    // The page asks the host to read the account again (index.js `/refresh`): at most once per HOST_REFRESH_GAP_MS for a timer or a focus, per HOST_REFRESH_ACTION_GAP_MS after a team action.
    const HOST_REFRESH_GAP_MS = 25000
    const HOST_REFRESH_ACTION_GAP_MS = 3000
    const winLevel = (w) => (w.exhausted === true ? 'full' : w.used_percent >= QUOTA_NEAR_PERCENT ? 'near' : 'ok')
    /** One window as a bar: its label, percent and level, and one note line: the window's length (« Last 7 days ») while there is room, « Back in about 3 h » only once it is used
     *  up and the server gave the time (never a time for a window that is not used up: the windows are rolling, there is no reset moment). A cap an admin set says where. */
    const winRowOf = (w, key, label, name, t, now) => {
      const full = w.exhausted === true
      const window = quotaWindowLabel(w.window_seconds, t)
      const when = full ? quotaWhen(w.resets_at, now, t) : null
      const cap = w.kind === 'member' && w.scope === 'team' ? quotaFill(t('quotaCap'), { name }) : ''
      // Nothing to fill: no percent, no bar and no time of return.
      if (w.empty === true) return { key, label, percent: null, level: full ? 'full' : 'ok', note: t('winNone') + cap, full, title: t('winNone') + cap }
      const note = (full ? (when !== null ? quotaFill(t('winBack'), { when }) : t('winFull')) : quotaFill(t('winLast'), { window })) + cap
      const percent = full ? 100 : Math.max(0, Math.min(100, Math.round(w.used_percent)))
      return { key, label, percent, level: winLevel(w), note, full, title: full && when === null ? quotaFill(t('quotaBackUnknown'), { window }) : note }
    }
    /** The plan card of the menu, by role: a team shows « Team » (its pool, about 30 days) and « You » (5 hours and 7 days, plus any other window of yours that is used up), an owner or
     *  admin also gets « Manage » and, once the pool is used up, « Add credits »; a member gets neither. A personal space shows one allowance bar and, on Free, « Upgrade ». A team
     *  nobody bought a plan for offers « Choose a plan ». `facts` is the host's quota answer for the ACTIVE space, null until read. */
    const PLAN_POOL_SECONDS = 2592000
    const PLAN_OWN_SECONDS = [18000, 604800]
    const planCardModel = (o) => {
      const t = o.t
      const space = o.space
      const team = space !== null && space !== undefined && spaceIsPersonal(space) !== true
      const name = team && typeof space.name === 'string' && space.name !== '' ? space.name : t('quotaWorkspace')
      const model = { title: o.title, team, rows: [], actions: [] }
      if (o.planInfo.none === true) { model.actions.push('choose'); return model }
      const facts = o.facts !== null && o.facts !== undefined && o.facts.ok === true ? o.facts : null
      const now = o.now !== undefined ? o.now : Date.now() + quotaSkew(facts)
      const windows = facts !== null ? quotaWindows(facts) : []
      const pool = windows.filter((x) => x.kind === 'pool')
      const own = windows.filter((x) => x.kind === 'member')
      if (facts !== null && facts.payment_blocked === true) model.rows.push({ key: team ? 'team' : 'allowance', label: team ? t('winTeam') : t('winAllowance'), percent: 100, level: 'full', note: t('winPayment'), full: true, title: t('winPayment') })
      else if (team) {
        const poolW = quotaBlocking(pool) || pool.filter((x) => x.window_seconds === PLAN_POOL_SECONDS)[0] || pool.slice().sort((a, b) => b.window_seconds - a.window_seconds)[0] || null
        if (poolW !== null) model.rows.push(winRowOf(poolW, 'team', t('winTeam'), name, t, now))
        const mine = PLAN_OWN_SECONDS.map((s) => own.filter((x) => x.window_seconds === s)[0]).filter((x) => x !== undefined)
        for (const x of own.filter((y) => y.exhausted === true)) if (mine.indexOf(x) < 0) mine.push(x)
        if (mine.length === 0 && quotaMostUsed(own) !== null) mine.push(quotaMostUsed(own))
        for (const x of mine.sort((a, b) => a.window_seconds - b.window_seconds)) model.rows.push(winRowOf(x, 'you', t('winYou'), name, t, now))
      }
      // A personal space has no allowance row: the number is the Kybernos plan's, which means nothing to a person on a key of their own, and the composer's chip
      // (kybernos-usage) already shows it, on a Kybernos model only. Only a blocked payment (above) is worth the menu's space.
      if (team && spaceIsAdmin(space)) {
        model.actions.push('manage')
        if (facts !== null && (facts.payment_blocked === true || pool.some((x) => x.exhausted === true))) model.actions.push('credits')
      }
      if (o.planInfo.free === true) model.actions.push('upgrade')
      return model
    }
    /** One row of the menu's list of spaces: tile, name, a subtitle (« Admin · 6 members », and for the personal space « <you> · <plan> »), the usage percent of the window that counts
     *  (`quotaMeterOf`'s choice) and whether it is the active one. `o.facts`: `{ usage, members, plan }` as the host's summary gives it, null when not read. */
    const spaceRowOf = (w, o) => {
      const t = o.t
      const view = espaceVue(w, t)
      const facts = o.facts !== null && o.facts !== undefined && typeof o.facts === 'object' ? o.facts : null
      const personal = spaceIsPersonal(w)
      const role = spaceRoleOf(w)
      const roleWord = role === 'owner' ? t('roleOwner') : (role === 'admin' ? t('roleAdmin') : (role === 'member' ? t('roleMember') : ''))
      // The space kind leads the subtitle: switching spaces changes what is shared, and the row must say which space
      // the person is in before it says their role in it (« Personnel · … » vs « Équipe · Propriétaire · 6 membres »).
      const kindWord = personal ? t('spaceKindPersonal') : t('spaceKindTeam')
      const parts = personal
        ? [kindWord, typeof o.userName === 'string' ? o.userName : '', typeof o.planLabel === 'string' ? o.planLabel : '']
        : [kindWord, roleWord, facts !== null && Number.isInteger(facts.members) ? quotaCount(t, 'spaceMembers', facts.members) : '']
      const meter = facts !== null && Array.isArray(facts.usage)
        ? quotaMeterOf({ ok: true, workspace: { id: w.id, name: view.name, role: w.role, personal }, usage: facts.usage, payment_blocked: false, skew_ms: o.skew }, t, o.now)
        : null
      return { id: w.id, name: view.name, initials: view.initials, hue: spaceHue(w), sub: parts.filter((p) => p !== '').join(' · '), percent: meter !== null ? meter.percent : null, level: meter !== null ? meter.level : 'ok', title: meter !== null ? meter.title : undefined, current: w.id === o.activeId }
    }
    // The composer's cues in a team space: a coloured pill on memory, a pill on the working folder, « Message <Team>… » and the new chat's heading. The personal space has none.
    // ONE switch decides whether the memory pill says the personal memory is off. It becomes true only when the memory session lands (branch feat/teams-memory-cut: a team space then
    // injects nothing personal and captures nothing into it); until then the pill must not promise it.
    const PERSONAL_MEMORY_CUT = true
    // `folder` is the team's working folder when the host has made one (`state.space_folder`: team-folder.mjs); a team without one has no folder pill, none is invented.
    const spaceCueOf = (space, folder, t, personalOff = PERSONAL_MEMORY_CUT) => {
      if (space === null || space === undefined || typeof space !== 'object' || spaceIsPersonal(space)) return null
      const view = espaceVue(space, t)
      const where = typeof folder === 'string' && folder.trim() !== '' ? folder.trim() : null
      return {
        team: true,
        name: view.name,
        hue: spaceHue(space),
        memory: t(personalOff === true ? 'cueMemoryOff' : 'cueMemory'),
        memoryTitle: t(personalOff === true ? 'cueMemoryOffTip' : 'cueMemoryTip'),
        folder: where !== null ? { label: quotaFill(t('cueFolder'), { name: view.name }), title: where } : null,
        placeholder: quotaFill(t('cuePlaceholder'), { name: view.name }),
        heading: quotaFill(t('cueHeading'), { name: view.name }),
      }
    }
    /** What the placeholder text node of the composer should become. `node` is what the sweep read (`text`, and `ours` / `orig`: what we wrote and what stood before, null while we
     *  never touched it), `want` the team's words, or null outside a team space and for a disabled box. Returns the next `{ text, ours, orig, swap: { from, to } }` (the `swap` is for the input's
     *  own copies of the words), or null when nothing changes. Leaving the team puts DSH's text back only while ours is still what is shown: a text DSH drew since is never put back over.
     *  KNOWN GAP: in a team space DSH's plan hint and queue hint (drawn in the same node) are replaced by ours too, because nothing on the page says which state a placeholder belongs to. */
    const placeholderNext = (node, want) => {
      if (want !== null) {
        if (node.text === want) return null
        const before = node.ours !== null && node.text === node.ours ? node.orig : node.text
        return { text: want, ours: want, orig: before, swap: { from: [before, node.ours].filter((x) => x !== null), to: want } }
      }
      if (node.ours === null) return null
      const mine = node.text === node.ours
      return { text: mine ? node.orig : node.text, ours: null, orig: null, swap: mine ? { from: [node.ours], to: node.orig } : { from: [], to: node.text } }
    }
    /** Where the « Switch team » list sits. From a tablet's width up it is a 248 px panel beside the menu (clamped to the window). On a phone there is no room beside the menu: a 248 px
     *  panel shifted over it cut the names (« Join with an invitat… »), so it takes the window's width less a margin. */
    const SUB_PANEL_WIDTH = 248
    const SUB_PANEL_PHONE_MAX = 520
    const subPanelBox = (menuRect, viewportWidth) => {
      const top = Math.max(8, menuRect.top)
      if (viewportWidth <= SUB_PANEL_PHONE_MAX) return { left: 8, top, width: viewportWidth - 16 }
      return { left: Math.max(8, Math.min(menuRect.right + 8, viewportWidth - (SUB_PANEL_WIDTH + 8))), top, width: SUB_PANEL_WIDTH }
    }
    // The account menu of a COLLAPSED rail: the card there is a 44 px button and the sidebar column clips what overflows it, so a menu that took the card's
    // width was a 44 px strip with a sideways scrollbar. It is drawn fixed on <body> instead, at least RAIL_MENU_WIDTH wide, anchored above the card and kept inside the window.
    const RAIL_MENU_WIDTH = 264
    const railMenuBox = (cardRect, viewportWidth, viewportHeight) => {
      const width = Math.min(Math.max(Math.round(cardRect.width), RAIL_MENU_WIDTH), viewportWidth - 16)
      const bottom = Math.max(8, Math.round(viewportHeight - cardRect.top) + 10)
      return { left: Math.max(8, Math.min(Math.round(cardRect.left), viewportWidth - width - 8)), bottom, width, maxHeight: Math.max(160, viewportHeight - bottom - 8) }
    }
    // <teams-menu:end>

    // ── The « To approve » page: the one thread (approvals-thread.mjs) ────────────────────────────────────────────────────────────────────────
    // Everything that waits for the person, from every circuit, in one list. The host keeps nothing it does not have to and decides nothing; this page shows what it reads word for word and
    // sends the person's own click back. « Approve » starts a few seconds during which « Do not send » really stops it: the host holds it, not this page.
    const APPROVALS_ID = 'approvals'
    const APPROVALS_READ_MS = 5000
    /** A tap this soon after the list moved was meant for what was there before (a thumb on a phone). */
    const APPROVALS_STILL_MS = 400
    const APPROVALS_CSS = `
.kbap{box-sizing:border-box;color:var(--dsw-alias-label-primary);font-size:13.5px;line-height:1.5;display:flex;flex-direction:column;gap:14px;min-width:0;width:100%}
.kbap>:not(.kb6-headrow){max-width:860px}
.kbap *{box-sizing:border-box}
.kbap button,.kbap input{font:inherit}
.kbap p,.kbap h1,.kbap h2,.kbap dl,.kbap dd,.kbap ol{margin:0;padding:0}
.kbap ol{list-style:none;display:flex;flex-direction:column;gap:12px}
.kbap :focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.kbap-mut{color:var(--dsw-alias-label-secondary)}
.kbap-tabs{display:flex;gap:6px;flex-wrap:wrap}
.kbap-tab{min-height:34px;padding:0 13px;border-radius:17px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.kbap-tab[aria-selected="true"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font-weight:600}
.kbap-n{margin-inline-start:6px;font-variant-numeric:tabular-nums}
.kbap-card{border:1px solid var(--dsw-alias-border-l2);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:11px;background:var(--dsw-alias-bg-base)}
.kbap-top{display:flex;gap:12px;align-items:flex-start;justify-content:space-between}
.kbap-top>div{min-width:0}
.kbap-card h2{font-size:16px;font-weight:600;line-height:1.35;overflow-wrap:anywhere}
.kbap-bd{flex:none;border-radius:11px;padding:2px 9px;font-size:12px;line-height:18px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);white-space:nowrap}
.kbap-bd[data-tone="soon"]{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#c98216) 16%,transparent);color:var(--dsw-alias-label-primary)}
.kbap-bd[data-tone="good"]{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#2e8b57) 16%,transparent);color:var(--dsw-alias-label-primary)}
.kbap-bd[data-tone="bad"]{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#d92d20) 14%,transparent);color:var(--dsw-alias-label-primary)}
.kbap-facts{display:grid;grid-template-columns:fit-content(45%) minmax(0,1fr);gap:5px 14px}
.kbap-facts dt{color:var(--dsw-alias-label-secondary)}
.kbap-facts dd{overflow-wrap:anywhere;font-weight:550}
.kbap-facts s{font-weight:400;color:var(--dsw-alias-label-secondary);margin-inline-end:7px}
.kbap-text{white-space:pre-wrap;overflow-wrap:anywhere;max-height:320px;overflow:auto;padding:11px 13px;border-radius:10px;background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-layer-2))}
.kbap-acts{display:flex;gap:9px;flex-wrap:wrap;align-items:center}
.kbap-btn{min-height:36px;padding:0 15px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font-weight:550;cursor:pointer}
.kbap-btn:hover{background:var(--dsw-alias-bg-layer-2)}
.kbap-btn[data-main="true"]{background:var(--dsw-alias-brand-primary);border-color:transparent;color:var(--dsw-alias-label-primary-foreground,#fff);font-weight:650}
.kbap-btn:disabled{opacity:.55;cursor:default}
.kbap-in{min-height:36px;min-width:0;padding:0 11px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:inherit}
.kbap-why{flex:1 1 220px}
.kbap-go{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.kbap-line{display:flex;gap:12px;align-items:flex-start;justify-content:space-between;padding:12px 2px;border-bottom:1px solid var(--dsw-alias-border-l1,var(--dsw-alias-border-l2))}
.kbap-line>div{min-width:0;overflow-wrap:anywhere}
.kbap ol.kbap-lines{gap:0}
.kbap-rule{display:flex;gap:10px;align-items:center;flex-wrap:wrap;min-height:40px}
.kbap-rule input[type="checkbox"]{width:18px;height:18px;flex:none}
.kbap-rule input[type="number"]{width:76px}
.kbap .kbap-note{padding:10px 13px;border-radius:10px;background:var(--dsw-alias-bg-layer-2)}
@media (max-width:640px){.kbap-card{padding:14px}.kbap-btn,.kbap-tab,.kbap-in{min-height:44px}.kbap-card .kbap-acts .kbap-btn{flex:1 1 auto}.kbap-top{flex-wrap:wrap}.kbap-facts{grid-template-columns:1fr;gap:0}.kbap-facts dd{margin-bottom:7px}}
`
    /** `{ Page, watch }`. `lang()` is the language of the app; `call(method, path, body)` reaches the host. */
    const makeApprovals = ({ lang, call, now = () => Date.now() }) => {
      const fe = (fr, en) => (lang() === 'fr' ? fr : en)
      const say = (v) => (typeof v === 'string' ? v : v !== null && typeof v === 'object' ? String((lang() === 'fr' ? v.fr : v.en) ?? v.en ?? '') : '')
      const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
      const clock = (at) => new Date(at).toLocaleTimeString(lang(), { hour: '2-digit', minute: '2-digit' })
      const dayOf = (at) => { const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime() }
      /** « today at 18:00 », « Thursday at 18:00 », « 8 January at 09:00 ». */
      const when = (at, t) => {
        const days = Math.round((dayOf(at) - dayOf(t)) / 86400000)
        const day = days === 0 ? fe('aujourd’hui', 'today') : days === 1 ? fe('demain', 'tomorrow') : days === -1 ? fe('hier', 'yesterday')
          : new Date(at).toLocaleDateString(lang(), Math.abs(days) < 7 && days > 0 ? { weekday: 'long' } : { day: 'numeric', month: 'long' })
        return day + fe(' à ', ' at ') + clock(at)
      }
      const minutes = (item, t) => Math.max(1, Math.ceil((item.expiresAt - t) / 60000))
      const agentName = (x) => (x.agent === null || x.agent === undefined || x.agent === 'main' ? 'Kaby' : String(x.agent))
      const outside = (item) => ['sends', 'computers', 'connectors'].indexOf(item.source) >= 0
      const failed = (code) => ({
        late: fe('Trop tard : la demande a expiré ou a reçu une réponse ailleurs. Rien n’est parti d’ici.', 'Too late: the request ran out or was answered elsewhere. Nothing left from here.'),
        changed: fe('Le contenu a changé entre-temps. Rien n’a été fait.', 'The content changed in the meantime. Nothing was done.'),
        not_from_page: fe('La demande a changé depuis que tu l’as lue. Relis-la avant de répondre.', 'The request changed since you read it. Read it again before you answer.'),
        unreachable: fe('Pas de réponse du serveur. Rien n’a été fait, réessaie.', 'The server did not answer. Nothing was done, try again.'),
      }[code] || fe('Ça n’a pas marché. Rien n’a été fait.', 'It did not work. Nothing was done.'))
      /** What the person reads first: the soonest deadline; without one, last. */
      const order = { deadline: (a, b) => (a.expiresAt || Infinity) - (b.expiresAt || Infinity), arrival: (a, b) => (b.at || 0) - (a.at || 0) }
      const wordsOf = (x) => fold([say(x.title), say(x.module), say(x.text), agentName(x), x.reason, ...(x.facts || []).flatMap((f) => [say(f.label), say(f.was), say(f.now)])].filter(Boolean).join(' '))
      const pick = (items, bar) => {
        const q = fold((bar.query || '').trim())
        const groups = bar.groups || {}
        const inGroup = (id, v) => !Array.isArray(groups[id]) || groups[id].length === 0 || groups[id].indexOf(v) >= 0
        const rows = items.filter((x) => (q === '' || wordsOf(x).includes(q)) && inGroup('module', say(x.module)) && inGroup('agent', agentName(x)) && inGroup('outcome', x.outcome))
        if (bar.sort === undefined) return rows
        const by = [...rows].sort(order[bar.sort] || order.deadline)
        return bar.dir === (bar.sort === 'arrival' ? 'asc' : 'desc') ? by.reverse() : by
      }
      const facet = (id, label, items, of) => {
        const counts = new Map()
        for (const x of items) counts.set(of(x), (counts.get(of(x)) || 0) + 1)
        return { id, label, options: [...counts].map(([v, count]) => ({ id: v, label: v, count })) }
      }
      const Bar = ({ kit, state, onUpdate, placeholder, groups, sorts }) => (kit !== null && typeof kit.KbToolbar === 'function'
        ? h(kit.KbToolbar, { page: true, state, onUpdate, hideView: true, showFav: false, searchPlaceholder: placeholder, facets: { groups }, ...(sorts === undefined ? { hideSort: true } : { sortOptions: sorts }) })
        : h('input', { type: 'search', className: 'kbap-in', value: state.query, 'aria-label': placeholder, placeholder, onChange: (e) => onUpdate({ query: e.target.value }) }))

      const Card = ({ item, t, act, still }) => {
        const [refusing, setRefusing] = React.useState(false)
        const [why, setWhy] = React.useState('')
        const [busy, setBusy] = React.useState(false)
        const [error, setError] = React.useState('')
        const title = 'kbap-' + item.key
        const send = async (path, body) => { setBusy(true); setError(''); const r = await act(path, { key: item.key, ...body }); setBusy(false); if (r.ok !== true) setError(failed(r.error)); else setRefusing(false) }
        const approve = (decision) => (e) => {
          // a click a script made, or one that was meant for what stood here a moment ago
          if ((e.nativeEvent && e.nativeEvent.isTrusted === false) || !still()) return
          send('answer', { decision, nonce: item.nonce })
        }
        const secs = item.leavesAt === undefined ? 0 : Math.max(0, Math.ceil((item.leavesAt - t) / 1000))
        const soon = Number.isFinite(item.expiresAt) && item.expiresAt - t < 3600000
        const text = say(item.text)
        return h('li', { className: 'kbap-card', 'data-kb': 'approval', 'data-id': item.key, 'aria-labelledby': title },
          h('div', { className: 'kbap-top' },
            h('div', null, h('h2', { id: title }, say(item.title)),
              h('p', { className: 'kbap-mut' }, [say(item.module), agentName(item) + (item.person ? fe(', pour ', ', for ') + item.person : ''), item.via === 'automation' ? fe('par une automatisation', 'by an automation') : '', item.at ? when(item.at, t) : ''].filter((x) => x !== '').join(' · '))),
            Number.isFinite(item.expiresAt) ? h('span', { className: 'kbap-bd', 'data-kb': 'approval-deadline', ...(soon ? { 'data-tone': 'soon' } : {}) }, soon ? fe('Encore ' + minutes(item, t) + ' min', minutes(item, t) + ' min left') : fe('Avant ', 'Before ') + when(item.expiresAt, t)) : null),
          (item.facts || []).length > 0 ? h('dl', { className: 'kbap-facts' }, item.facts.map((f, i) => h(React.Fragment, { key: i }, h('dt', null, say(f.label)),
            h('dd', null, f.was ? h('s', null, say(f.was)) : null, f.now ? say(f.now) : fe('vide', 'empty'))))) : null,
          text !== '' ? h('div', { className: 'kbap-text', 'data-kb': 'approval-text', tabIndex: 0, role: 'group', 'aria-label': fe('Le contenu exact', 'The exact content') }, text) : null,
          (item.files || []).length > 0 ? h('p', null, h('b', null, fe('Fichiers : ', 'Files: ')), item.files.map((f) => f.name + (f.size === null ? '' : ' (' + Math.max(1, Math.round(f.size / 1024)) + ' ' + fe('Ko', 'KB') + ')')).join(', ')) : null,
          item.reason ? h('p', null, h('b', null, fe('Motif donné par l’agent : ', 'The agent’s reason: ')), item.reason) : null,
          h('p', { className: 'kbap-mut' }, item.why ? fe('Pourquoi cette demande : ', 'Why you are asked: ') + say(item.why) + ' ' : '',
            Number.isFinite(item.expiresAt) ? (outside(item) ? fe('Sans réponse, rien ne part.', 'Without an answer, nothing is done.') : fe('Sans réponse, rien ne change.', 'Without an answer, nothing changes.')) : ''),
          item.leavesAt !== undefined
            ? h('div', { className: 'kbap-go' }, h('p', { role: 'status', 'data-kb': 'approval-leaving' }, secs > 0 ? fe('Approuvé. Ça part dans ' + secs + ' s.', 'Approved. It leaves in ' + secs + ' s.') : fe('C’est en train de partir.', 'It is leaving now.')),
              h('button', { type: 'button', className: 'kbap-btn', 'data-kb': 'approval-stop', disabled: busy || secs === 0, onClick: () => send('stop', {}) }, fe('Ne pas lancer', 'Do not send')))
            : refusing
              ? h('form', { className: 'kbap-acts', onSubmit: (e) => { e.preventDefault(); send('answer', { decision: 'denied', reason: why }) } },
                h('input', { className: 'kbap-in kbap-why', autoFocus: true, value: why, maxLength: 300, 'data-kb': 'approval-why', 'aria-label': fe('Motif du refus, facultatif', 'Why you refuse, optional'), placeholder: fe('Pourquoi ? (facultatif)', 'Why? (optional)'), onChange: (e) => setWhy(e.target.value), onKeyDown: (e) => { if (e.key === 'Escape') setRefusing(false) } }),
                h('button', { type: 'submit', className: 'kbap-btn', 'data-main': 'true', 'data-kb': 'approval-refuse-send', disabled: busy }, fe('Refuser', 'Refuse')),
                h('button', { type: 'button', className: 'kbap-btn', onClick: () => setRefusing(false) }, fe('Retour', 'Back')))
              : h('div', { className: 'kbap-acts' },
                h('button', { type: 'button', className: 'kbap-btn', 'data-main': 'true', 'data-kb': 'approval-allow', disabled: busy, 'aria-describedby': title, onClick: approve('allowed') }, fe('Approuver', 'Approve')),
                item.turn === true ? h('button', { type: 'button', className: 'kbap-btn', 'data-kb': 'approval-allow-turn', disabled: busy, onClick: approve('allowed_turn') }, fe('Approuver jusqu’à la fin de ce travail', 'Approve until this work ends')) : null,
                h('button', { type: 'button', className: 'kbap-btn', 'data-kb': 'approval-refuse', disabled: busy, 'aria-describedby': title, onClick: () => setRefusing(true) }, fe('Refuser', 'Refuse'))),
          error !== '' ? h('p', { className: 'kbap-note', role: 'alert' }, error) : null)
      }

      const OUTCOME = { approved: ['good', () => fe('Approuvé et fait', 'Approved and done')], denied: ['', () => fe('Refusé', 'Refused')], expired: ['', () => fe('Expiré, rien n’a été fait', 'Ran out, nothing was done')], failed: ['bad', () => fe('Approuvé, pas fait', 'Approved, not done')] }
      const Done = ({ d, t }) => {
        const [tone, word] = OUTCOME[d.outcome] || ['', () => '']
        return h('li', { className: 'kbap-line', 'data-kb': 'approval-done', 'data-outcome': d.outcome },
          h('div', null, h('b', null, d.title ? say(d.title) : say(d.module)), h('p', { className: 'kbap-mut' }, [say(d.module), agentName(d), when(d.at, t), d.by && d.by.name ? fe('réponse de ', 'answered by ') + d.by.name : ''].filter((x) => x !== '').join(' · ')),
            d.reason ? h('p', null, fe('Motif : ', 'Why: ') + d.reason) : null, d.error ? h('p', { className: 'kbap-mut' }, failed(d.error)) : null),
          h('span', { className: 'kbap-bd', ...(tone === '' ? {} : { 'data-tone': tone }) }, word()))
      }

      const Rules = ({ rules, save }) => {
        const r = rules.products
        const number = (key, max, before, after) => {
          const on = r[key] !== null
          return h('div', { className: 'kbap-rule' }, h('input', { type: 'checkbox', id: 'kbap-r-' + key, 'data-kb': 'rule-' + key, checked: on, onChange: () => save({ [key]: on ? null : (key === 'price' ? 20 : 10) }) }), h('label', { htmlFor: 'kbap-r-' + key }, before),
            h('input', { type: 'number', className: 'kbap-in', min: 1, max, step: 1, disabled: !on, key: String(r[key]), defaultValue: on ? r[key] : '', 'aria-label': before + ' ' + after, 'data-kb': 'rule-' + key + '-n',
              onBlur: (e) => { const v = Number(e.target.value); if (Number.isInteger(v) && v >= 1 && v <= max) { if (v !== r[key]) save({ [key]: v }) } else e.target.value = r[key] ?? '' }, onKeyDown: (e) => { if (e.key === 'Enter') e.target.blur() } }), after)
        }
        const yes = (key, text) => h('div', { className: 'kbap-rule' }, h('input', { type: 'checkbox', id: 'kbap-r-' + key, 'data-kb': 'rule-' + key, checked: r[key], onChange: () => save({ [key]: !r[key] }) }), h('label', { htmlFor: 'kbap-r-' + key }, text))
        return h('section', { className: 'kbap', 'data-kb': 'approval-rules' },
          r ? h('div', { className: 'kbap-card' }, h('h2', null, fe('Produits : un agent te demande avant de…', 'Products: an agent asks you before it…')),
            number('price', 100, fe('baisser un prix de', 'lowers a price by'), fe('% ou plus', '% or more')), number('stock', 1000000, fe('changer un stock de', 'moves a stock by'), fe('unités ou plus', 'units or more')),
            yes('sale', fe('mettre un produit en vente', 'puts a product on sale')), yes('remove', fe('retirer un produit de la vente ou le supprimer', 'takes a product off sale or deletes it')),
            h('p', { className: 'kbap-mut' }, fe('Plusieurs petites baisses dans la même journée comptent ensemble. Tes propres changements ne demandent rien.', 'Several small changes in one day count together. Your own changes ask nothing.')))
            : h('p', { className: 'kbap-mut' }, fe('Les règles des produits apparaissent ici quand l’app Produits est installée.', 'The rules of the products show here once the Products app is there.')),
          h('p', { className: 'kbap-mut' }, fe('Un agent ne peut ni répondre ici, ni changer ces règles.', 'An agent can neither answer here nor change these rules.')))
      }

      const Page = (props) => {
        const kit = props !== null && props !== undefined && props.toolbar ? props.toolbar : null
        const [data, setData] = React.useState(null)
        const [down, setDown] = React.useState(false)
        const [tab, setTab] = React.useState('wait')
        const [bar, setBar] = React.useState({ query: '', sort: 'deadline', dir: 'asc', groups: {} })
        const [past, setPast] = React.useState({ query: '', groups: {} })
        const [note, setNote] = React.useState('')
        const [t, setT] = React.useState(now())
        const left = React.useRef(new Set())
        const asked = React.useRef(0)
        const moved = React.useRef({ keys: '', at: 0 })
        const read = React.useCallback(async () => {
          asked.current += 1
          const mine = asked.current
          const r = await call('GET', '/approvals')
          if (mine !== asked.current) return
          if (r.ok !== true) { setDown(true); return }
          setDown(false)
          // the host's clock tells the time left, whatever the computer's own says
          r.skew = r.now - now()
          const keys = new Set(r.items.map((i) => i.key))
          for (const key of left.current) {
            if (keys.has(key)) continue
            left.current.delete(key)
            const d = r.done.find((x) => x.key === key)
            setNote(d === undefined || d.outcome === 'approved' ? fe('C’est fait : ', 'Done: ') + say(d && d.title) : failed(d.error))
          }
          for (const i of r.items) if (i.leavesAt !== undefined) left.current.add(i.key); else left.current.delete(i.key)
          setData(r)
          setT(now() + r.skew)
          publish(r.items)
        }, [])
        const leaving = data !== null && data.items.some((i) => i.leavesAt !== undefined)
        React.useEffect(() => { read(); return () => { asked.current += 1 } }, [read])
        React.useEffect(() => {
          const timer = window.setInterval(() => { if (document.hidden !== true) read() }, leaving ? 1000 : APPROVALS_READ_MS)
          window.addEventListener('focus', read)
          return () => { window.clearInterval(timer); window.removeEventListener('focus', read) }
        }, [read, leaving])
        const act = async (path, body) => { const r = await call('POST', '/approvals/' + path, body); if (r.ok === true) setNote(r.state === 'denied' ? fe('Refusé. Rien n’a été fait.', 'Refused. Nothing was done.') : r.state === 'waiting' ? fe('Arrêté. Rien n’est parti, la demande attend toujours.', 'Stopped. Nothing left, the request still waits.') : ''); await read(); return r }
        const save = async (rules) => { const r = await call('POST', '/approvals/rules', { source: 'products', rules }); if (r.ok === true) setNote(fe('Règle enregistrée.', 'Rule saved.')); await read() }
        const items = data === null ? [] : data.items
        const rows = pick(items, bar)
        const keys = rows.map((i) => i.key).join(' ')
        if (moved.current.keys !== keys) moved.current = { keys, at: now() }
        const still = () => now() - moved.current.at >= APPROVALS_STILL_MS
        const patch = (set) => (p) => set((b) => Object.assign({}, b, p))
        const tabs = [['wait', fe('À valider', 'To approve'), items.length], ['done', fe('Déjà répondu', 'Answered'), 0], ['rules', fe('Règles', 'Rules'), 0]]
        const filtered = (b) => (b.query || '').trim() !== '' || Object.values(b.groups || {}).some((g) => g.length > 0)
        const none = (b, text) => h('p', { className: 'kbap-mut', 'data-kb': 'approvals-empty' }, filtered(b) ? fe('Rien ne correspond à ta recherche ou à tes filtres.', 'Nothing matches your search or filters.') : text)
        const done = data === null ? [] : data.done
        return h('div', { className: 'kbap', 'data-kb': 'approvals-page' },
          h('header', { className: 'kb6-headrow' }, h('div', { className: 'kb6-headcol' }, h('div', { className: 'kb6-titlerow' }, typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Home ? h(window.__KB_MODULE__.Home) : null, pageHead({ as: 'h1', className: 'kb6-title', title: fe('À valider', 'To approve') }))),
            typeof window !== 'undefined' && window.__KB_MODULE__ && window.__KB_MODULE__.Actions ? h(window.__KB_MODULE__.Actions, { id: 'approvals', title: fe('À valider', 'To approve') }) : null),
          h('p', { className: 'kbap-mut' }, fe('Tout ce qui attend ta réponse, quel que soit le module. Tu lis exactement ce qui partira, puis tu décides.', 'Everything that waits for your answer, whatever the module. You read exactly what will be sent, then you decide.')),
          h('div', { className: 'kbap-tabs', role: 'tablist' }, tabs.map(([id, label, n]) => h('button', { key: id, type: 'button', role: 'tab', className: 'kbap-tab', 'data-kb': 'approvals-tab-' + id, 'aria-selected': tab === id ? 'true' : 'false', onClick: () => setTab(id) }, label, n > 0 ? h('span', { className: 'kbap-n' }, n) : null))),
          h('div', { role: 'status', 'aria-live': 'polite' }, note !== '' ? h('p', { className: 'kbap-note', 'data-kb': 'approvals-note' }, note) : null),
          down ? h('p', { className: 'kbap-note', role: 'alert' }, fe('La liste n’a pas pu être lue. Nouvel essai dans quelques secondes.', 'The list could not be read. Trying again in a few seconds.')) : null,
          data !== null && data.unreachable.length > 0 && tab === 'wait' ? h('p', { className: 'kbap-note', role: 'alert', 'data-kb': 'approvals-partial' }, fe('Certaines demandes n’ont pas pu être lues : la liste peut être incomplète.', 'Some requests could not be read: the list may be incomplete.')) : null,
          data === null ? (down ? null : h('p', { className: 'kbap-mut', role: 'status' }, fe('Lecture des demandes…', 'Reading the requests…')))
            : tab === 'wait' ? h(React.Fragment, null,
              items.length > 0 ? h(Bar, { kit, state: bar, onUpdate: patch(setBar), placeholder: fe('Chercher une demande', 'Search the requests'), groups: [facet('module', fe('Module', 'Module'), items, (x) => say(x.module)), facet('agent', fe('Demandé par', 'Asked by'), items, agentName)], sorts: [{ id: 'deadline', label: fe('Échéance', 'Deadline') }, { id: 'arrival', label: fe('Arrivée', 'Arrival') }] }) : null,
              rows.length > 0 ? h('ol', null, rows.map((item) => h(Card, { key: item.key, item, t, act, still }))) : none(bar, fe('Rien à valider. Tes agents travaillent, tu seras prévenu ici.', 'Nothing to approve. Your agents are at work, you will be told here.')))
              : tab === 'done' ? h(React.Fragment, null,
                done.length > 0 ? h(Bar, { kit, state: past, onUpdate: patch(setPast), placeholder: fe('Chercher une réponse', 'Search the answers'), groups: [facet('module', fe('Module', 'Module'), done, (x) => say(x.module)), { id: 'outcome', label: fe('Résultat', 'Outcome'), options: Object.entries(OUTCOME).map(([id, o]) => ({ id, label: o[1](), count: done.filter((d) => d.outcome === id).length })).filter((o) => o.count > 0) }] }) : null,
                pick(done, past).length > 0 ? h('ol', { className: 'kbap-lines' }, pick(done, past).map((d) => h(Done, { key: d.key + d.at, d, t }))) : none(past, fe('Aucune réponse pour l’instant.', 'No answer yet.')))
                : h(Rules, { rules: data.rules, save }))
      }

      /** The dot of the menu row. */
      const publish = (items) => { try { window.__KB_MENU_STATE__.set(APPROVALS_ID, { need: items.filter((i) => i.leavesAt === undefined).length }) } catch (e) { /* an older core: no dot */ } }
      const watch = () => {
        const look = () => { if (document.hidden !== true) call('GET', '/approvals').then((r) => { if (r.ok === true) publish(r.items) }) }
        look()
        const timer = window.setInterval(look, 30000)
        return () => window.clearInterval(timer)
      }
      return { Page, watch, pick, when }
    }

    // <join-link:begin> joining a team with an invitation link (plan « Équipes », step 4; test-join-link.mjs plays this block on its own)
    // Pure. A pasted link is only a CARRIER for the token: its host is read to warn, never to call anything. The host route sends the token to the ACTIVE server's own API and to
    // no other address, so a link that names another host cannot take the token anywhere.
    const INVITE_TOKEN = /^[A-Za-z0-9_-]{16,200}$/
    const INVITE_PATH = /\/invitations\/accept\/?$/
    const INVITE_INPUT_MAX = 4000
    /** What was pasted -> `{ ok: true, token, host }` (`host`: where the link points, null for a bare token) or `{ ok: false, reason }`: `empty`, `junk` (not a link and not a token),
     *  `not_invitation` (a link, but not an invitation's) or `no_token` (an invitation's link without a usable token). Takes a whole link, the token alone, `token=<token>`, and a link
     *  inside the e-mail's own sentence; the token may ride the query or the fragment. */
    const parseInvitation = (text) => {
      if (typeof text !== 'string') return { ok: false, reason: 'empty' }
      const clip = text.slice(0, INVITE_INPUT_MAX)
      const bare = clip.trim().replace(/^[<"'\u0060([]+/u, '').replace(/[>"'\u0060)\].,;:!?]+$/u, '')
      if (bare === '') return { ok: false, reason: 'empty' }
      if (INVITE_TOKEN.test(bare)) return { ok: true, token: bare, host: null }
      const named = /^token=([A-Za-z0-9_-]{16,200})$/u.exec(bare)
      if (named !== null) return { ok: true, token: named[1], host: null }
      const links = clip.match(/https?:\/\/[^\s<>"'\u0060]+/giu)
      if (links === null) return { ok: false, reason: 'junk' }
      let reason = 'not_invitation'
      for (const raw of links) {
        let url = null
        try { url = new URL(raw.replace(/[.,;:!?)\]]+$/u, '')) } catch (e) { url = null }
        if (url === null || INVITE_PATH.test(url.pathname) !== true) continue
        reason = 'no_token'
        const asked = [url.searchParams.get('token')]
        if (url.hash.length > 1) asked.push(new URLSearchParams(url.hash.slice(1)).get('token'))
        const token = asked.filter((x) => typeof x === 'string' && INVITE_TOKEN.test(x))[0]
        if (token !== undefined) return { ok: true, token, host: url.host }
      }
      return { ok: false, reason }
    }
    /** The host's answer (`invitation/preview` or `invitation/accept`) -> the sentence to say (a dictionary key) and whether the server's own page is worth offering as a way out.
     *  The server answers ONE 404 for an unknown, used, withdrawn, expired or someone else's invitation, so one sentence names all of them; a full team keeps the link valid. */
    const joinFailure = (res) => {
      const code = res !== null && res !== undefined && typeof res === 'object' && typeof res.error === 'string' ? res.error : ''
      if (code === 'invitation_unusable') return { key: 'joinGone', browser: false }
      if (code === 'seat_limit') return { key: 'joinSeats', browser: false }
      if (code === 'rate_limited') return { key: 'joinBusy', browser: false }
      if (code === 'unreachable') return { key: 'joinDown', browser: false }
      if (code === 'token_shape') return { key: 'joinJunk', browser: false }
      if (code === 'non_connecte') return { key: 'joinSignedOut', browser: false }
      return { key: 'joinFailed', browser: true }
    }
    /** The sentence under the pasted box when the text is no invitation. */
    const joinParseKey = (reason) => (reason === 'empty' ? 'joinEmpty' : (reason === 'no_token' ? 'joinNoToken' : (reason === 'not_invitation' ? 'joinNotInvitation' : 'joinJunk')))
    /** The server's own page for this invitation: the way out when the native flow fails in a way nobody planned for. Built on the ACTIVE server's web address only. */
    const joinBrowserUrl = (webUrl, token) => {
      if (typeof webUrl !== 'string' || INVITE_TOKEN.test(token) !== true) return null
      try {
        const base = new URL(webUrl)
        if (base.protocol !== 'https:' && base.protocol !== 'http:') return null
        return base.origin + '/invitations/accept?token=' + encodeURIComponent(token)
      } catch (e) { return null }
    }
    /** A link whose host is not the active server's: said as a hint on a refusal (the token may belong to another server). Never blocks. */
    const joinOtherHost = (linkHost, webUrl) => {
      if (typeof linkHost !== 'string' || linkHost === '' || typeof webUrl !== 'string') return null
      try { const mine = new URL(webUrl).host; return mine !== '' && mine.toLowerCase() !== linkHost.toLowerCase() ? { link: linkHost, active: mine } : null } catch (e) { return null }
    }
    // <join-link:end>


    // How often the card's meter reads the allowance again while it is on screen (it also reads on focus and after a refusal).
    const QUOTA_METER_REFRESH_MS = 120000

    // <mfa-note-text>
    // A workspace that asks its members for a second factor: inside the grace it says by when, after it the person is turned away (DSH can only say « API key is invalid »
    // to them). `mfa` is what the host read for the active space (`space_plan.mfa`), `fmt` formats a date. Pure.
    const mfaNoteText = (mfa, name, t, fmt) => {
      if (mfa === null || mfa === undefined || typeof mfa !== 'object') return null
      const who = typeof name === 'string' && name !== '' ? name : t('quotaWorkspace')
      if (mfa.state === 'blocked') return { short: t('mfaBlockedShort'), long: quotaFill(t('mfaBlockedLong'), { name: who }) }
      if (mfa.state === 'grace') {
        const date = typeof mfa.ends === 'string' ? fmt(mfa.ends) : null
        if (date === null || date === undefined) return null
        return { short: quotaFill(t('mfaGraceShort'), { date }), long: quotaFill(t('mfaGraceLong'), { name: who, date }) }
      }
      return null
    }
    // </mfa-note-text>

    return {
      // Only `slots` is declared (the one essential service): `locale` is
      // read with `ctx.get()` and keeps a French fallback, as in
      // kybernos-plugin, so that a missing locale does not block the mount.
      inject: ['slots'],
      apply(ctx) {
        const slots = ctx.get('slots')
        if (slots === undefined || slots === null) {
          console.error('[kybernos-cloud] slots service unavailable: no interface')
          return
        }
        // The language is what Kybernos resolved (window.__KB_LANG_RESOLVE__, the one rule of every bundle): « kybernos » (the French of
        // the product) or fr* is French, « en » English, a translated language (es, ar…) is served through its pack — see t() — and any
        // other, or nothing resolved, reads English. It used to be re-derived here from DSH's own locale, which is « en » under the
        // Language page's French: the French dictionary was never reached.
        const langRaw = () => {
          try { return String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : (localStorage.getItem('kybernos.theme.lang') || 'en')) } catch (e) { return 'en' } // the stored choice when the resolver is not there yet (this bundle may load first)
        }
        const lang = () => {
          const act = langRaw()
          if (act === 'kybernos') return 'fr'
          const base = act.split(/[-_]/)[0]
          if (base === 'fr') return 'fr'
          if (base === 'en' || base === '') return 'en'
          if (kbPackFor(base) !== null) return base
          // A language we have nothing for: English is the fallback, never French.
          return 'en'
        }
        // The translated pack for a language, read once per language and per page
        // (t() runs hundreds of times per render). The browser's copy is kept in
        // step with the disk store (~/.dsh/kybernos/i18n/<lang>.json) by the
        // always-on runtime in @local/kybernos.
        const packCache = { lang: null, dict: null }
        const kbPackFor = (id) => {
          if (packCache.lang === id && packCache.dict !== null) return packCache.dict
          try {
            const raw = localStorage.getItem('kybernos.i18n.' + id)
            if (raw !== null) {
              const d = JSON.parse(raw)
              if (d !== null && typeof d === 'object' && Object.keys(d).length > 0) {
                packCache.lang = id
                packCache.dict = d
                return d
              }
            }
          } catch (e) { /* storage unavailable */ }
          return null
        }
        // Ids in the shared translation store are namespaced ('cloud.<key>') so the
        // bundle vocabulary never collides with kbt keys or another bundle's.
        const KB_PACK_PREFIX = 'cloud.'
        const t = (key) => {
          const pack = kbPackFor(lang())
          if (pack !== null) {
            const v = pack[KB_PACK_PREFIX + key]
            // A row that follows another sentence starts with a space, which the translation job trims away.
            if (typeof v === 'string' && v !== '') return /^\s/.test(DICT.en[key] || '') && !/^\s/.test(v) ? ' ' + v : v
          }
          // A « 1 » twin (« 1 hour ») a translated language has no text for: the key comes back, so quotaCount keeps the plural row, never the English singular.
          if (key.length > 1 && key.slice(-1) === '1' && DICT.en[key.slice(0, -1)] !== undefined && lang() !== 'en' && lang() !== 'fr') return key
          // French is served from its own dictionary first (it used to fall behind the English one: the French half was never shown).
          if (lang() === 'fr') {
            const fr = DICT.fr[key]
            if (fr !== undefined) return fr
          }
          const en = DICT.en[key]
          if (en !== undefined) return en
          const fr = DICT.fr[key]
          if (fr !== undefined) return fr
          return key
        }
        const fmtDate = (iso) => {
          if (typeof iso !== 'string' || iso === '') return null
          const d = new Date(iso)
          if (Number.isNaN(d.getTime())) return null
          const l = lang()
          return d.toLocaleDateString(l === 'en' ? 'en-GB' : l === 'fr' ? 'fr-FR' : l, { day: '2-digit', month: 'short', year: 'numeric' })
        }
        // The hour a pairing code stops working (a date alone said « Session 10 Oct 2026 », as if the connection lasted until then).
        const fmtTime = (iso) => {
          if (typeof iso !== 'string' || iso === '') return null
          const d = new Date(iso)
          if (Number.isNaN(d.getTime())) return null
          const l = lang()
          return d.toLocaleTimeString(l === 'en' ? 'en-GB' : l === 'fr' ? 'fr-FR' : l, { hour: '2-digit', minute: '2-digit' })
        }
        // What the card says for a failure the host reports with one of its internal codes (French words, kept for the tests and the logs):
        // a sentence the person can act on. A code nobody mapped is shown as it is, after the title, so nothing is hidden from a bug report.
        const errorWords = (code) => {
          const c = String(code === undefined || code === null ? '' : code)
          if (c === 'reseau' || c === 'injoignable' || c === 'reseau_indisponible') return t('errNet')
          if (c === 'trop_de_demandes') return t('errBusy')
          if (c === 'demarrage_impossible') return t('errStart')
          if (c === 'profil_indisponible') return t('errProfile')
          if (c === 'reponse_illisible' || c === 'reponse illisible') return t('errUnreadable')
          return c
        }

        // Displayed name. `kybernos_users.name` is empty for now: NO product
        // path writes it (the Profiles screen keeps the name locally).
        // Rather than a mute « — », we show the local part of the email —
        // marked as a fallback (greyed out + tooltip) so a derived value is not
        // passed off as the real name. As soon as a name exists (entered on the
        // Kybernos side, or refreshed by /v1/me), that is what is displayed.
        const displayName = (user) => {
          const name = typeof user.name === 'string' ? user.name.trim() : ''
          if (name !== '') return { value: name, fallback: false }
          const email = typeof user.email === 'string' ? user.email.trim() : ''
          const at = email.indexOf('@')
          const local = at > 0 ? email.slice(0, at) : ''
          return local !== ''
            ? { value: local, fallback: true }
            : { value: '', fallback: false }
        }

        // A dialog is drawn on <body>, never inside the slot that renders it. The footer slot is hidden on a phone (mobile.css keeps it at 0 x 0 and
        // `visibility:hidden`, the account menu being drawn by the phone layer) and the drawer column is itself a fixed, transformed box: a scrim drawn inside
        // either is invisible or only covers the drawer. On a desktop nothing changes (the scrim was `position:fixed; inset:0` already).
        const onBody = (node) => {
          try { if (typeof document !== 'undefined' && document.body !== null && document.body !== undefined) return ReactDOM.createPortal(node, document.body) } catch (e) { /* no DOM: drawn in place */ }
          return node
        }

        const Row = (props) => h('div', { className: 'kbc-row' },
          h('span', { className: 'kbc-k' }, props.label),
          h('span', {
            className: props.fallback === true ? 'kbc-v kbc-v-fallback' : 'kbc-v',
            title: props.hint,
          }, props.value))
        // The member's own extra budget (kybernos-server ADR 0066), told by the plan route for a team space and absent elsewhere (a personal space, an older server): nothing is drawn then.
        const ExtraRow = (props) => {
          const face = extraFaceOf(props.extra, t)
          return face === null ? null : h(Row, { label: t('extra'), value: face.value, hint: face.hint })
        }

        // ── Signing in with a code sent by e-mail: one full page (validated mock-up v6, screens s6 to s6f) ───────────────────
        // The host does the work (/kybernos-cloud/signin/*, signin-email.mjs): this page holds the address and the digits, never a session nor a token. Google and Apple are
        // drawn and greyed « Soon » until their sign-in is plugged in.
        const googleMark = () => h('svg', { viewBox: '0 0 48 48', width: 20, height: 20, 'aria-hidden': 'true' },
          h('path', { fill: '#EA4335', d: 'M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z' }),
          h('path', { fill: '#4285F4', d: 'M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z' }),
          h('path', { fill: '#FBBC05', d: 'M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z' }),
          h('path', { fill: '#34A853', d: 'M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z' }))
        const appleMark = () => h('svg', { viewBox: '0 0 24 24', width: 21, height: 21, 'aria-hidden': 'true', fill: '#000' },
          h('path', { d: 'M16.37 12.64c-.02-2.35 1.92-3.48 2.01-3.54-1.09-1.6-2.8-1.82-3.4-1.84-1.45-.15-2.83.85-3.56.85-.74 0-1.87-.83-3.08-.81-1.58.02-3.04.92-3.86 2.34-1.65 2.85-.42 7.07 1.18 9.39.78 1.13 1.72 2.41 2.94 2.36 1.18-.05 1.63-.76 3.06-.76 1.43 0 1.83.76 3.08.74 1.27-.02 2.08-1.15 2.86-2.29.9-1.31 1.27-2.59 1.29-2.65-.03-.01-2.47-.95-2.52-3.79zM14.03 5.72c.65-.79 1.09-1.88.97-2.97-.94.04-2.07.62-2.74 1.41-.6.7-1.13 1.82-.99 2.89 1.05.08 2.11-.53 2.76-1.33z' }))

        const SignInScreen = (props) => {
          const [step, setStep] = React.useState('start') // 'start' | 'code' | 'terms' | 'second'
          const [email, setEmail] = React.useState(typeof props.email === 'string' ? props.email : '')
          const [code, setCode] = React.useState('')
          const [backup, setBackup] = React.useState(false)
          const [busy, setBusy] = React.useState(null) // 'sending' | 'checking'
          const [problem, setProblem] = React.useState(null) // { key, n }
          const [resent, setResent] = React.useState(false)
          const [wait, setWait] = React.useState(0)
          // Where the server publishes its terms and its privacy policy (read again when the person comes back from one of them).
          const [legal, readLegal] = useAccountRead('/legal')
          const [stuck, setStuck] = React.useState(false) // this account's second step cannot be done here: the browser remains
          const busyRef = React.useRef(false)
          const wrongRef = React.useRef(0)
          const acceptRef = React.useRef(false)
          const liveRef = React.useRef(true)
          const boxRef = React.useRef(null)
          React.useEffect(() => { liveRef.current = true; return () => { liveRef.current = false } }, [])

          React.useEffect(() => {
            if (wait <= 0) return undefined
            const id = window.setTimeout(() => setWait((n) => Math.max(0, n - 1)), 1000)
            return () => window.clearTimeout(id)
          }, [wait])
          // The field of the step takes the focus, and takes it back after a refusal. A step with no field leaves it on the page itself: Enter must never accept the terms by accident.
          React.useEffect(() => {
            if (busy !== null || boxRef.current === null) return
            const first = boxRef.current.querySelector('[data-first]') || boxRef.current
            if (first !== document.activeElement) first.focus()
          }, [step, backup, busy])

          /** One call to the host at a time; `null` when the page is gone or a call is running. */
          const ask = async (what, path, payload) => {
            if (busyRef.current === true) return null
            busyRef.current = true
            setBusy(what)
            setProblem(null)
            setResent(false)
            let res = null
            try { res = await callLocal(path, 'POST', payload) } catch (e) { res = { ok: false, error: 'network' } }
            busyRef.current = false
            if (liveRef.current !== true) return null
            setBusy(null)
            if (res.connected === true) { props.onDone(res); return null }
            // A server (or a host) without this door: the browser pairing, as before.
            if (res.error === 'unsupported') { props.onBrowser(); return null }
            return res
          }

          const sendCode = async (again) => {
            const res = await ask('sending', '/signin/code', { email: email.trim(), lang: lang() })
            if (res === null) return
            if (res.ok === true) {
              wrongRef.current = 0
              setCode('')
              setStuck(false)
              setWait(res.resend_after > 0 ? res.resend_after : 30)
              setStep('code')
              setResent(again === true)
              return
            }
            setProblem(signInWords(res, null))
          }

          const verify = async (digits) => {
            const res = await ask('checking', '/signin/verify', Object.assign({ email: email.trim(), code: digits }, acceptRef.current === true ? { accept_terms: true } : {}))
            if (res === null) return
            setCode('')
            if (res.ok === true && res.step === 'second_factor') { setBackup(false); setStep('second'); return }
            if (res.error === 'terms_required') { readLegal(); setStep('terms'); return }
            if (res.error === 'second_factor_unavailable') setStuck(true)
            if (res.error === 'wrong_code') wrongRef.current += 1
            setProblem(signInWords(res, SIGNIN_CODE_TRIES - wrongRef.current))
          }

          const second = async (value) => {
            const res = await ask('checking', '/signin/second-factor', { code: value, backup: backup })
            if (res === null) return
            setCode('')
            if (res.error === 'start_again') setStep('start')
            setProblem(signInWords(res, null))
          }

          const back = () => {
            if (step === 'start') return props.onClose()
            if (step === 'second') void callLocal('/signin/cancel', 'POST').catch(() => null)
            setStep('start')
            setCode('')
            setProblem(null)
            setResent(false)
            setStuck(false)
          }
          // Opened with the address already typed (the first run): the code is asked for at once. The yes to the documents was given there, if they were shown.
          React.useEffect(() => {
            if (typeof props.email !== 'string' || props.email.trim() === '') return
            acceptRef.current = props.accepted === true
            void sendCode(false)
          }, [])
          const backRef = React.useRef(back)
          backRef.current = back
          React.useEffect(() => {
            const onKey = (ev) => { if (ev.key === 'Escape') backRef.current() }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [])
          // The page covers the app: Tab stays on it.
          const keepTab = (ev) => {
            if (ev.key !== 'Tab' || boxRef.current === null) return
            const all = Array.from(boxRef.current.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])'))
            if (all.length === 0) return
            const edge = ev.shiftKey === true ? all[0] : all[all.length - 1]
            const on = document.activeElement
            if (on !== edge && on !== boxRef.current && boxRef.current.contains(on)) return
            ev.preventDefault()
            ;(ev.shiftKey === true ? all[all.length - 1] : all[0]).focus()
          }

          const docs = signInDocs(legal)
          const terms = (accepting) => {
            const key = signInTermsKey(docs, accepting)
            if (key === null) return null
            return h('p', { key: 'terms', className: accepting === true ? 'kbsi-sub' : 'kbsi-terms', 'data-kb': 'signin-terms' }, signInSentence(t(key)).map((part, i) => (part.doc === undefined
              ? part.text
              : h('a', { key: i, className: 'kbsi-doc', href: legal[part.doc].url, target: '_blank', rel: 'noopener noreferrer', 'data-kb': 'signin-' + part.doc }, t(part.doc === 'terms' ? 'siTermsLink' : 'siPrivacyLink')))))
          }
          const head = (title, ...under) => [
            h('h2', { key: 'title', id: 'kbsi-title' }, title),
            h('p', { key: 'sub', className: 'kbsi-sub' }, ...under),
          ]
          const said = () => {
            if (busy === 'checking') return h('p', { key: 'said', className: 'kbsi-note', role: 'status', 'data-kb': 'signin-status' }, t('siChecking'))
            if (problem !== null) return h('p', { key: 'said', className: 'kbsi-err', role: 'alert', 'data-kb': 'signin-error' }, quotaFill(t(problem.key), { n: problem.n }))
            return resent === true ? h('p', { key: 'said', className: 'kbsi-note', role: 'status', 'data-kb': 'signin-status' }, t('siResent')) : null
          }
          const link = (kb, words, onClick, off) => h('button', { key: kb, type: 'button', className: 'kbsi-a', 'data-kb': 'signin-' + kb, disabled: off === true, onClick: onClick }, words)
          const links = (...all) => h('div', { key: 'links', className: 'kbsi-links' }, ...all)
          const digits = (onFull) => h('div', { key: 'digits', className: 'kbsi-digits' + (problem !== null && code === '' ? ' kbsi-bad' : '') },
            h('input', {
              className: 'kbsi-code', type: 'text', inputMode: 'numeric', autoComplete: 'one-time-code', 'aria-label': t('siCodeLabel'), 'data-first': '', 'data-kb': 'signin-code', value: code, readOnly: busy !== null,
              // A pasted « 482 913 » is the same code.
              onChange: (ev) => {
                if (busyRef.current === true) return
                const next = String(ev.target.value).replace(/\D/g, '').slice(0, SIGNIN_CODE_LENGTH)
                setCode(next)
                if (next.length === SIGNIN_CODE_LENGTH) void onFull(next)
              },
            }),
            Array.from({ length: SIGNIN_CODE_LENGTH }, (_, i) => h('i', { key: i, 'aria-hidden': 'true', className: i === Math.min(code.length, SIGNIN_CODE_LENGTH - 1) ? 'kbsi-cur' : undefined }, code.charAt(i))))
          const soon = (kb, mark, words) => h('button', { key: kb, type: 'button', className: 'kbsi-sso', disabled: true, 'data-kb': 'signin-' + kb }, mark(), h('span', null, words), h('span', { className: 'kbsi-soon' }, t('siSoon')))

          let kids = []
          if (step === 'start') {
            kids = head(t('siTitle'), t('siSub')).concat([
              props.ended === true ? h('p', { key: 'ended', className: 'kbsi-note', role: 'status' }, t('footEnded')) : null,
              soon('google', googleMark, t('siGoogle')),
              soon('apple', appleMark, t('siApple')),
              h('div', { key: 'or', className: 'kbsi-or' }, t('siOr')),
              h('form', {
                key: 'form', className: 'kbsi-form', noValidate: true,
                // The yes is the one of the person who had the sentence under their eyes.
                onSubmit: (ev) => { ev.preventDefault(); acceptRef.current = docs.length > 0; void sendCode(false) },
              },
              h('input', { className: 'kbsi-mail', type: 'email', name: 'email', autoComplete: 'email', placeholder: t('siEmail'), 'aria-label': t('siEmail'), 'data-first': '', 'data-kb': 'signin-email', value: email, readOnly: busy !== null, onChange: (ev) => setEmail(ev.target.value) }),
              h('button', { type: 'submit', className: 'kbsi-go', disabled: busy !== null, 'data-kb': 'signin-continue' }, busy === 'sending' ? t('siSending') : t('siContinue'))),
              said(),
              h('p', { key: 'hint', className: 'kbsi-hint' }, t('siCodeHint')),
              terms(false),
            ])
          } else if (step === 'code') {
            kids = head(t('siCodeTitle'), t('siCodeSent'), h('br'), h('b', null, email.trim())).concat([
              digits(verify),
              said(),
              links(
                link('resend', busy === 'sending' ? t('siSending') : (wait > 0 ? quotaFill(t('siResendIn'), { n: wait }) : t('siResend')), () => { void sendCode(true) }, wait > 0 || busy !== null),
                link('address', t('siWrongAddress'), back),
                stuck === true ? link('browser', t('siBrowser'), () => props.onBrowser()) : null),
            ])
          } else if (step === 'terms') {
            kids = head(t('siLastStep'), t('siForAccount'), h('br'), h('b', null, email.trim())).concat([
              docs.length > 0 ? terms(true) : h('p', { key: 'noterms', className: 'kbsi-err', role: 'alert' }, t('siTermsMissing')),
              // The code was used up by the refusal: the yes asks for a new one.
              docs.length > 0
                ? h('button', { key: 'accept', type: 'button', className: 'kbsi-go', disabled: busy !== null, 'data-kb': 'signin-accept', onClick: () => { acceptRef.current = true; void sendCode(true) } }, busy === 'sending' ? t('siSending') : t('siAccept'))
                : h('button', { key: 'again', type: 'button', className: 'kbsi-go', 'data-kb': 'signin-terms-again', onClick: () => readLegal() }, t('retry')),
              said(),
              links(link('cancel', t('siCancel'), back)),
            ])
          } else {
            kids = head(t('siSecondTitle'), backup === true ? t('siBackupSub') : t('siSecondSub')).concat([
              backup === true
                ? h('form', { key: 'backup', className: 'kbsi-form', noValidate: true, onSubmit: (ev) => { ev.preventDefault(); void second(code.trim()) } },
                  h('input', { className: 'kbsi-mail', type: 'text', autoComplete: 'off', autoCapitalize: 'off', spellCheck: false, 'aria-label': t('siBackupLabel'), placeholder: t('siBackupLabel'), 'data-first': '', 'data-kb': 'signin-backup-code', value: code, readOnly: busy !== null, onChange: (ev) => setCode(ev.target.value) }),
                  h('button', { type: 'submit', className: 'kbsi-go', disabled: busy !== null || code.trim() === '', 'data-kb': 'signin-backup-go' }, t('siContinue')))
                : digits(second),
              said(),
              links(
                link('backup', backup === true ? t('siUseApp') : t('siUseBackup'), () => { setBackup(backup !== true); setCode(''); setProblem(null) }),
                link('cancel', t('siCancel'), back)),
            ])
          }

          return onBody(h('div', { className: props.over === true ? 'kbsi kbsi-over' : 'kbsi', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kbsi-title', 'data-kb': 'signin-screen', 'data-step': step, ref: boxRef, tabIndex: -1, onKeyDown: keepTab },
            h('button', { type: 'button', className: 'kbsi-x', onClick: back, 'aria-label': step === 'start' ? t('close') : t('siBack'), 'data-kb': 'signin-back' }, step === 'start' ? '✕' : '←'),
            h('div', { className: 'kbsi-col' }, kids)))
        }

        const CloudCard = (props) => {
          const [view, setView] = React.useState({ phase: 'loading' })
          const [copied, setCopied] = React.useState(false)
          const liveRef = React.useRef(true)
          React.useEffect(() => () => { liveRef.current = false }, [])
          // The full-page e-mail sign-in replaces the code card when the host and its server offer it. The phone app keeps its own door (store rules: no sign-up inside it),
          // and so does a person who was sent to the browser from the page.
          const browserRef = React.useRef(false)
          const pageRef = React.useRef(false) // the page is up: Escape is its own business
          const emailOffered = async () => {
            if (inPhoneApp === true || browserRef.current === true) return false
            try { const o = await callLocal('/sign-in-options', 'GET'); return o !== null && o !== undefined && o.ok === true && o.email === true } catch (e) { return false }
          }
          const signedOut = async (next) => settle(Object.assign({}, next, { email: await emailOffered() }))

          const settle = (next) => {
            if (liveRef.current !== true) return
            setView(next)
            // The button's dot follows the state of the card without waiting for a
            // close/reopen (otherwise it would stay green after
            // « Sign out »).
            if (typeof props.onConnection === 'function') props.onConnection(next.phase === 'connected')
          }

          const load = React.useCallback(async () => {
            const status = await callLocal('/status', 'GET')
            if (status.connected === true) {
              const fresh = await callLocal('/refresh', 'POST')
              if (fresh.connected === true) return settle({ phase: 'connected', state: fresh.state })
              if (fresh.status === 'revoked') return signedOut({ phase: 'revoked' })
              // Network unavailable: the cached profile is kept.
              if (status.state !== undefined && status.state !== null) return settle({ phase: 'connected', state: status.state, stale: true })
              return settle({ phase: 'error', error: fresh.error || 'profil_indisponible' })
            }
            if (status.status === 'pending') return settle({ phase: 'pairing', pairing: status.pairing })
            // The server ended this connection: the card says « Reconnection required » and offers it, instead of the first-time words.
            if (status.status === 'revoked') return signedOut({ phase: 'revoked' })
            return signedOut({ phase: 'disconnected' })
          }, [])

          React.useEffect(() => { void load() }, [load])

          // The card only closed on a click outside it: Escape did not respond
          // (finding of the visual campaign). We listen for the key as long as
          // the card is mounted.
          React.useEffect(() => {
            const onKey = (ev) => { if (ev.key === 'Escape' && pageRef.current !== true) props.onClose() }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [props.onClose])

          // Pairing: the host half is polled every 2 s until the claim.
          React.useEffect(() => {
            if (view.phase !== 'pairing') return undefined
            const id = window.setInterval(async () => {
              const res = await callLocal('/poll', 'POST')
              if (res.connected === true) return settle({ phase: 'connected', state: res.state })
              if (res.status === 'pending') return
              // The host keeps the pairing through a rate limit, a 5xx, a network drop or a page that is not the server's: try again
              // on the next tick instead of showing an error that the next tick would have cleared.
              if (res.ok === false && (res.error === 'reseau' || res.error === 'trop_de_demandes' || res.error === 'reponse_illisible' || res.error === 'reponse illisible')) {
                const until = view.pairing !== undefined && view.pairing !== null ? Date.parse(view.pairing.expires_at) : NaN
                if (Number.isFinite(until) && until < Date.now()) return settle({ phase: 'error', error: res.error, server: res.server })
                return
              }
              if (res.status === 'denied') return settle({ phase: 'disconnected', note: 'denied' })
              if (res.status === 'expired') return settle({ phase: 'disconnected', note: 'expired' })
              settle({ phase: 'error', error: res.error || 'reseau', server: res.server })
            }, 2000)
            return () => window.clearInterval(id)
          }, [view.phase])

          const connect = async () => {
            // In the phone app, on the app's server: its own sign-in screen, no code to carry to a browser.
            if (shellCan('signin') === true) {
              const at = await callLocal('/server', 'GET')
              if (onAppServer(at.server, at.source) === true) {
                try { window.location.assign('kybernos://signin'); if (typeof props.onClose === 'function') props.onClose(); return } catch (e) { /* the code below */ }
              }
            }
            // Not asked yet (the card just signed out): the e-mail page if it is offered.
            const known = view.email
            setView({ phase: 'loading' })
            if (known === undefined && await emailOffered() === true) return settle({ phase: 'disconnected', email: true })
            await pair()
          }
          const pair = async () => {
            setView({ phase: 'loading' })
            const res = await callLocal('/start', 'POST')
            if (res.ok === false) return settle({ phase: 'error', error: res.error || 'demarrage_impossible', server: res.server })
            if (res.connected === true) return settle({ phase: 'connected', state: res.state })
            settle({ phase: 'pairing', pairing: res.pairing })
          }
          // The page ended well: say it, tell the footer and the other plugins, and get out of the way.
          const emailDone = (res) => {
            pageToast(res.new_account === true ? t('siNewDone') : t('siDone'))
            try { window.dispatchEvent(new Event('kybernos-cloud:profile-changed')) } catch (e) { /* Event absent */ }
            if (typeof props.onConnection === 'function') props.onConnection(true)
            props.onClose()
          }
          const toBrowser = () => { browserRef.current = true; void pair() }

          // Opened from the « Sign in » CTA of the footer: pairing starts
          // right away, ONCE only — without this latch, a cancel would bring
          // the state back to `disconnected` and restart the request
          // in a loop.
          const autoRef = React.useRef(false)
          React.useEffect(() => {
            if (props.autoStart !== true || autoRef.current === true) return
            if (view.phase !== 'disconnected' && view.phase !== 'revoked') return
            autoRef.current = true
            // The e-mail page asks for the address itself; only the phone app's door is opened for the person.
            if (view.email !== true) void connect()
          }, [view.phase])

          const cancel = async () => {
            await callLocal('/disconnect', 'POST', { confirm: true })
            browserRef.current = false
            await signedOut({ phase: 'disconnected' })
          }

          const disconnect = async () => {
            setView({ phase: 'loading' })
            await callLocal('/disconnect', 'POST', { confirm: true })
            settle({ phase: 'disconnected' })
          }

          const copy = async () => {
            const code = view.pairing !== undefined && view.pairing !== null ? view.pairing.user_code : null
            if (typeof code !== 'string' || code === '') return
            try { await navigator.clipboard.writeText(code); setCopied(true) } catch (e) { /* clipboard refused */ }
          }

          // Opening the page also puts the code on the clipboard (the click is the gesture the browser asks for), so that what is left to do there is to paste it: the page
          // asks for the code to be typed on purpose (it shows nothing of it, so that a link someone sent cannot get a device approved by itself).
          const openPage = () => {
            const url = view.pairing !== undefined && view.pairing !== null ? view.pairing.activation_url : null
            copy()
            if (typeof url === 'string' && url !== '') window.open(url, '_blank', 'noopener,noreferrer')
          }

          const header = h('div', { className: 'kbc-head' },
            h('span', { className: 'kbc-title' }, t('menu')),
            h('button', { type: 'button', className: 'kbc-x', onClick: props.onClose, 'aria-label': t('close') }, '\u00d7'))

          const body = []

          if (view.phase === 'loading') {
            body.push(h('div', { className: 'kbc-body', key: 'b' }, t('loading')))
          } else if (view.phase === 'disconnected') {
            body.push(h('div', { className: 'kbc-body', key: 'b' }, t('subtitle')))
            if (view.note === 'expired' || view.note === 'denied') {
              body.push(h('div', { className: 'kbc-note kbc-warn', key: 'n' }, view.note === 'denied' ? t('pairingDenied') : t('pairingExpired')))
            }
            body.push(h('div', { className: 'kbc-actions', key: 'a' },
              h('button', { type: 'button', className: 'kbc-btn-primary', onClick: connect }, t('connect'))))
          } else if (view.phase === 'pairing') {
            const pairing = view.pairing !== undefined && view.pairing !== null ? view.pairing : {}
            body.push(h('div', { className: 'kbc-body', key: 'b' }, t('pairingBody')))
            body.push(h('div', { className: 'kbc-code', key: 'c' }, pairing.user_code || t('none')))
            if (pairing.expires_at !== undefined && pairing.expires_at !== null) {
              body.push(h(Row, { key: 'e', label: t('pairingExpires'), value: fmtTime(pairing.expires_at) || t('none') }))
            }
            body.push(h('div', { className: 'kbc-actions', key: 'a' },
              h('button', { type: 'button', className: 'kbc-btn-primary', onClick: openPage }, t('openPage')),
              h('button', { type: 'button', className: 'kbc-btn-ghost', onClick: copy }, copied ? t('copied') : t('copyCode')),
              h('button', { type: 'button', className: 'kbc-btn-ghost', onClick: cancel }, t('cancel'))))
            body.push(h('div', { className: 'kbc-note', key: 'w' }, t('waiting')))
          } else if (view.phase === 'connected') {
            const st = view.state !== undefined && view.state !== null ? view.state : {}
            const user = st.user !== undefined && st.user !== null ? st.user : {}
            const workspaces = Array.isArray(st.workspaces) ? st.workspaces : []
            // The card is the short answer to « who am I connected as »: the e-mail, the plan, the teams, and the way out. The name, the device, the session and the
            // account's other tools (models, DSH chats, memory) are on the full page (a click on the name in the sidebar footer), not here.
            body.push(h('div', { className: 'kbc-rows', key: 'r' },
              h(Row, { label: t('email'), value: user.email || t('none') }),
              // The plan of the ACTIVE team, as the footer chip says it (the profile's `plan` is the account's word and reads « team » as soon as the person is in
              // any team, next to a chip that says « Solo Studio »): the card said « Plan team » for a personal Solo Studio space right after the pairing.
              h(Row, { label: t('plan'), value: planNameOf(st, user, t) }),
              h(ExtraRow, { extra: st.space_plan !== undefined && st.space_plan !== null ? st.space_plan.extra : null })))
            body.push(h('div', { key: 'wl' },
              h('div', { className: 'kbc-note', style: { marginTop: '12px' } }, t('workspaces')),
              h('div', { className: 'kbc-ws' }, workspaces.length === 0
                ? h('div', { className: 'kbc-note' }, t('none'))
                : workspaces.map((ws, i) => h('div', { className: 'kbc-ws-item', key: String(ws.id || i) },
                  h('span', null, ws.name || t('none')),
                  h('span', { className: 'kbc-badge' }, String(ws.kyber_count === undefined ? 0 : ws.kyber_count) + ' ' + t('kybers')))))))
            if (view.stale === true) body.push(h('div', { className: 'kbc-note kbc-warn', key: 's' }, t('errorTitle')))
            body.push(h('div', { className: 'kbc-actions', key: 'a' },
              h('button', { type: 'button', className: 'kbc-btn-ghost', onClick: disconnect }, t('disconnect'))))
          } else if (view.phase === 'revoked') {
            body.push(h('div', { className: 'kbc-body kbc-warn', key: 'b' }, t('revokedTitle')))
            body.push(h('div', { className: 'kbc-note', key: 'n' }, t('revokedBody')))
            body.push(h('div', { className: 'kbc-actions', key: 'a' },
              h('button', { type: 'button', className: 'kbc-btn-primary', onClick: connect }, t('reconnect'))))
          } else {
            // A server that does not answer is NAMED, with the way to another one when the registry has one (R-V-06); any other failure keeps its sentence.
            const down = serverDownNote(view, t, 'srvDownSignIn')
            body.push(h('div', { className: 'kbc-body kbc-err', key: 'b' }, t('errorTitle')))
            body.push(h('div', { className: 'kbc-note', key: 'n', 'data-kb': down !== null ? 'card-server-down' : undefined }, down !== null ? down.text : errorWords(view.error)))
            body.push(h('div', { className: 'kbc-actions', key: 'a' },
              h('button', { type: 'button', className: 'kbc-btn-primary', onClick: load }, t('retry')),
              down !== null && down.canSwitch === true ? h('button', { type: 'button', className: 'kbc-btn-ghost', 'data-kb': 'card-switch-server', onClick: () => { props.onClose(); openServersPage() } }, t('srvSwitch')) : null))
          }

          const page = (view.phase === 'disconnected' || view.phase === 'revoked') && view.email === true
          pageRef.current = page
          if (page) return h(SignInScreen, { ended: view.phase === 'revoked', onClose: props.onClose, onDone: emailDone, onBrowser: toBrowser })
          // Signing in: nothing is drawn but the veil until the way in is known, so a small card never flashes before the page.
          const veil = view.phase === 'loading' && props.signedOut === true && inPhoneApp !== true

          return onBody(h('div', { className: 'kbc-scrim', onClick: (e) => { if (e.target === e.currentTarget) props.onClose() } },
            veil ? null : h('div', { className: 'kbc-card', role: 'dialog', 'aria-label': t('menu') },
              header,
              h('div', null, body))))
        }

        // ── THE LIST OF SPACES (the account menu's top, or its « Switch team » panel) ────────────────────────────────────────────────
        // One list, two places: while the person has at most INLINE_SPACES_MAX spaces it is the top of the account menu itself; from one more it opens in the panel next to the
        // menu (the top row then stays « Switch team »). A row: the tile (a team has its own colour), the name, « Admin · 6 members » (the personal space: « you · plan »), the
        // usage percent with its bar and a check on the active one. Choosing hands the id to the footer (`onPick`): it owns the switch, because it keeps saying « switching »
        // until DSH has applied the new model route. The usage and head counts come from the host's summary (read when the menu opens); the active row follows the card's own read.
        const SpaceList = (props) => {
          const st = props.state !== undefined && props.state !== null ? props.state : {}
          const user = st.user !== undefined && st.user !== null ? st.user : {}
          const espaces = Array.isArray(st.workspaces) ? st.workspaces : []
          const actif = typeof st.active_workspace_id === 'string' ? st.active_workspace_id : null
          const summary = props.summary !== undefined && props.summary !== null && typeof props.summary === 'object' ? props.summary : null
          const quota = props.quota !== undefined && props.quota !== null && props.quota.ok === true ? props.quota : null
          const rows = espaces.filter((w) => w !== null && typeof w === 'object').map((w) => {
            const mine = summary !== null && summary.spaces !== null && typeof summary.spaces === 'object' ? summary.spaces[w.id] : undefined
            const live = w.id === actif && quota !== null
            const facts = mine !== undefined || live ? Object.assign({}, mine, live ? { usage: quota.usage } : {}) : null
            const planLabel = w.id === actif ? planNameOf(st, user, t) : (mine !== undefined && mine.plan !== null && mine.plan !== undefined && typeof mine.plan.label === 'string' ? (mine.plan.key === 'free' ? t('paFree') : mine.plan.label) : '')
            return spaceRowOf(w, { t: t, facts: facts, activeId: actif, userName: displayName(user).value, planLabel: planLabel, skew: live ? quotaSkew(quota) : quotaSkew(summary) })
          })
          const busy = props.busy === true
          return h(React.Fragment, null,
            rows.length === 0
              ? h('div', { className: 'kbc-note' }, t('none'))
              : rows.map((r, i) => h('button', {
                type: 'button', key: r.id || String(i), 'data-kb': 'space-row', 'data-space': r.id, 'data-percent': r.percent !== null ? String(r.percent) : undefined,
                className: 'kbfp-wsitem' + (r.current === true ? ' on' : ''),
                role: 'menuitem', 'aria-current': r.current === true ? 'true' : 'false', disabled: busy,
                // The name is cut with an ellipsis in a narrow list: the title is the only way to read a long one in full.
                title: r.sub !== '' ? r.name + ' · ' + r.sub : (r.name || undefined),
                onClick: () => { props.onPick(r.id) },
              },
              h('span', { className: 'kbfp-wstile', 'aria-hidden': 'true', 'data-kb-hue': r.hue !== null ? r.hue : undefined }, r.initials),
              h('span', { className: 'kbfp-wstxt' },
                h('span', { className: 'kbfp-wsname' }, r.name || t('none')),
                h('span', { className: 'kbfp-wssub' }, r.sub !== '' ? r.sub : (r.current === true ? t('spaceMark') : ''))),
              // The bar compares the spaces: with a single one it only contradicted the budget line right under it (a 24 h window against a month, no word saying so).
              r.percent !== null && rows.length > 1
                ? h('span', { className: 'kbfp-use kbfp-wsuse', 'data-level': r.level, 'data-kb': 'space-usage', 'data-percent': String(r.percent), title: r.title, role: 'img', 'aria-label': quotaFill(t('winUsed'), { pct: r.percent }) },
                  h('span', { className: 'kbfp-usepct' }, r.percent + '%'),
                  h('span', { className: 'kbfp-usebar', 'aria-hidden': 'true' }, h('span', { className: 'kbfp-usefill', style: { width: r.percent + '%' } })))
                : null,
              r.current === true ? h('span', { className: 'kbfp-wscheck', 'aria-hidden': 'true' }, h(CheckIcon, { size: 18 })) : null)),
            props.sep === true ? h('div', { className: 'kbfp-msep' }) : null,
            h('button', { type: 'button', className: 'kbfp-wsitem kbfp-wsact', role: 'menuitem', 'data-kb': 'space-create', onClick: props.onCreate },
              h('span', { className: 'kbfp-wsplus', 'aria-hidden': 'true' }, h(PlusIcon, { size: 18 })),
              h('span', { className: 'kbfp-wstxt' }, h('span', { className: 'kbfp-wsname' }, t('wsNewTitle')))),
            // Under « Create a team », in both places the list is drawn. Only a click opens the dialog: nothing here reads a link or calls the host by itself.
            typeof props.onJoin === 'function'
              ? h('button', { type: 'button', className: 'kbfp-wsitem kbfp-wsact', role: 'menuitem', 'data-kb': 'space-join', title: t('joinRow'), onClick: props.onJoin },
                h('span', { className: 'kbfp-wsplus', 'aria-hidden': 'true' }, h(LinkIcon, { size: 18 })),
                h('span', { className: 'kbfp-wstxt' }, h('span', { className: 'kbfp-wsname' }, t('joinRow'))))
              : null)
        }

        // The panel next to the menu, for four spaces and more. `summary` and `quota` are what the menu read; the footer does the switching.
        const SwitchPanel = (props) => {
          // Same rule as the account card: Escape closes the selector.
          React.useEffect(() => {
            const onKey = (ev) => { if (ev.key === 'Escape') props.onClose() }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [props.onClose])
          const popRef = React.useRef(null)
          React.useEffect(() => {
            const dehors = (ev) => {
              const n = popRef.current
              if (n !== null && n !== undefined && n.contains(ev.target) !== true) props.onClose()
            }
            document.addEventListener('mousedown', dehors)
            return () => document.removeEventListener('mousedown', dehors)
          }, [props.onClose])
          return h('div', { className: 'kbfp-switchbody', ref: popRef },
            h(SpaceList, { state: props.state, summary: props.summary, quota: props.quota, busy: props.busy, sep: true, onPick: (id) => { props.onClose(); props.onPick(id) }, onCreate: props.onCreate, onJoin: props.onJoin }))
        }

        // ── CREATING A WORKSPACE (the row's « + » button) ──────────────────
        // The hosted server stays in charge: the local route forwards the name,
        // and if creation is not allowed we REDIRECT to Kybernos
        // instead of inventing a local workspace.
        const NewSpacePanel = (props) => {
          React.useEffect(() => {
            const onKey = (ev) => { if (ev.key === 'Escape') props.onClose() }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [props.onClose])
          const [nom, setNom] = React.useState('')
          const [busy, setBusy] = React.useState(false)
          const [erreur, setErreur] = React.useState('')
          const [hosted, setHosted] = React.useState(null)

          const creer = async () => {
            if (busy === true) return
            const propre = nom.trim().slice(0, 60)
            if (propre === '') return
            setBusy(true)
            setErreur('')
            let res = null
            try { res = await callLocal('/space/create', 'POST', { name: propre }) } catch (e) { res = null }
            setBusy(false)
            if (res !== null && res.ok === true) { props.onCreated(res); props.onClose(); return }
            // Never a dialog that silently does nothing: the sentence says it was refused (with the server's code when there is one), and the hosted page stays offered.
            if (res !== null && typeof res.web_url === 'string' && res.web_url !== '') setHosted(res.web_url)
            setErreur(t('wsNewErr') + (res !== null && typeof res.status === 'number' && res.status > 0 ? ' (' + String(res.status) + ')' : ''))
          }

          return onBody(h('div', { className: 'kbc-scrim', onClick: (e) => { if (e.target === e.currentTarget) props.onClose() } },
            h('div', { className: 'kbc-card', role: 'dialog', 'aria-label': t('wsNewTitle'), 'data-kb': 'new-team', style: { maxWidth: '340px' } },
              // The card's own header (title, then the cross at the far end): the title used to run under a bare button.
              h('div', { className: 'kbc-head' },
                h('span', { className: 'kbc-title' }, t('wsNewTitle')),
                h('button', { type: 'button', className: 'kbc-x', onClick: props.onClose, 'aria-label': t('close') }, '\u00d7')),
              // What a team is, and that this one starts without a plan: said before the name is asked, not discovered at the first refused message.
              h('div', { className: 'kbc-body', 'data-kb': 'new-team-intro' }, t('wsNewIntro')),
              h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                h('input', {
                  type: 'text', className: 'kbc-input', value: nom, autoFocus: true,
                  placeholder: t('wsNewName'), 'aria-label': t('wsNewName'), disabled: busy,
                  onChange: (e) => setNom(e.target.value),
                  onKeyDown: (e) => { if (e.key === 'Enter') { void creer() } },
                }),
                hosted !== null
                  ? h('a', { className: 'kbws-link', href: hosted, target: '_blank', rel: 'noreferrer' }, t('wsNewHosted'))
                  : h('button', { type: 'button', className: 'kbc-btn-primary', disabled: busy || nom.trim() === '', onClick: () => { void creer() } }, t('wsNewCreate')),
                erreur !== '' ? h('div', { className: 'kbc-note kbc-warn' }, erreur) : null))))
        }

        // ── The padlock's sheet (Step 6 part 3): a row of the drawer that needs an account, tapped while nobody is signed in. One sentence about the ACCOUNT (not about what a model can do), « Sign in » and « Not now ». ──
        const PadlockSheet = (props) => {
          React.useEffect(() => {
            const onKey = (ev) => { if (ev.key === 'Escape') props.onClose() }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [props.onClose])
          const apps = props.row === 'connectors'
          const title = t(apps ? 'padlockAppsTitle' : 'padlockTasksTitle')
          return onBody(h('div', { className: 'kbc-scrim', 'data-kb': 'padlock-scrim', onClick: (e) => { if (e.target === e.currentTarget) props.onClose() } },
            h('div', { className: 'kbc-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, 'data-kb': 'padlock-sheet', 'data-row': props.row, style: { maxWidth: '340px' } },
              h('div', { className: 'kbc-head' },
                h('span', { className: 'kbc-title' }, title),
                h('button', { type: 'button', className: 'kbc-x', onClick: props.onClose, 'aria-label': t('close') }, '\u00d7')),
              h('div', { className: 'kbc-body', 'data-kb': 'padlock-text' }, t(apps ? 'padlockAppsText' : 'padlockTasksText')),
              h('div', { className: 'kbc-actions' },
                h('button', { type: 'button', className: 'kbc-btn-primary', 'data-kb': 'padlock-signin', autoFocus: true, onClick: props.onSignIn }, t('padlockSignIn')),
                h('button', { type: 'button', className: 'kbc-btn-ghost', 'data-kb': 'padlock-later', onClick: props.onClose }, t('padlockLater'))))))
        }

        // ── JOINING A TEAM WITH AN INVITATION LINK (the row under « Create a team ») ─────────────────────────────────────────────────
        // Two clicks, nothing before them: the person pastes the link (or just its code) and presses « Check »; the host asks the ACTIVE server what the invitation is for and the card
        // shows it (the team, who invited, the role, the address it was sent to); only then « Join the team » accepts it with the device token. The pasted text is read here (a link is
        // only a carrier for the token: its host is never called) and the token is held in this card's memory until it closes, never stored. Every refusal has its sentence; an
        // unplanned one offers the server's own page for the same invitation.
        const JoinPanel = (props) => {
          React.useEffect(() => {
            const onKey = (ev) => { if (ev.key === 'Escape') props.onClose() }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [props.onClose])
          const [text, setText] = React.useState('')
          const [step, setStep] = React.useState('paste')
          const [busy, setBusy] = React.useState(false)
          const [note, setNote] = React.useState('')
          const [found, setFound] = React.useState(null)
          const [preview, setPreview] = React.useState(null)
          const [exit, setExit] = React.useState(null)
          const live = React.useRef(true)
          React.useEffect(() => () => { live.current = false }, [])

          // The sentence for a refusal, with the hint about a link that comes from another server, and the way out when nothing planned for it happened.
          const refuse = (res, link) => {
            const f = joinFailure(res)
            const other = f.key === 'joinGone' || f.key === 'joinFailed' ? joinOtherHost(link.host, props.web) : null
            setNote(t(f.key) + (other !== null ? ' ' + quotaFill(t('joinOtherHost'), other) : ''))
            setExit(f.browser === true ? joinBrowserUrl(props.web, link.token) : null)
          }
          const check = async () => {
            if (busy === true) return
            const parsed = parseInvitation(text)
            setExit(null)
            if (parsed.ok !== true) { setNote(t(joinParseKey(parsed.reason))); return }
            setBusy(true)
            setNote('')
            let res = null
            try { res = await callLocal('/invitation/preview', 'POST', { token: parsed.token }) } catch (e) { res = null }
            if (live.current !== true) return
            setBusy(false)
            if (res !== null && res.ok === true && res.preview !== null && typeof res.preview === 'object') {
              setFound(parsed)
              setPreview(res.preview)
              setText('')
              setStep('preview')
              return
            }
            refuse(res, parsed)
          }
          const accept = async () => {
            if (busy === true || found === null) return
            setBusy(true)
            setNote('')
            setExit(null)
            let res = null
            try { res = await callLocal('/invitation/accept', 'POST', { token: found.token }) } catch (e) { res = null }
            if (live.current !== true) return
            setBusy(false)
            if (res !== null && res.ok === true && res.joined !== null && typeof res.joined === 'object') { props.onJoined(res); props.onClose(); return }
            refuse(res, found)
          }

          const roleWord = preview !== null ? t(preview.role === 'owner' ? 'roleOwner' : (preview.role === 'admin' ? 'roleAdmin' : 'roleMember')).toLowerCase() : ''
          const mismatch = preview !== null && typeof props.email === 'string' && props.email !== '' && typeof preview.email === 'string' && preview.email !== '' && preview.email.toLowerCase() !== props.email.toLowerCase()
          return onBody(h('div', { className: 'kbc-scrim', onClick: (e) => { if (e.target === e.currentTarget) props.onClose() } },
            h('div', { className: 'kbc-card', role: 'dialog', 'aria-label': t('joinRow'), 'data-kb': 'join-team', 'data-step': step, style: { maxWidth: '380px' } },
              h('div', { className: 'kbc-head' },
                h('span', { className: 'kbc-title' }, t('joinRow')),
                h('button', { type: 'button', className: 'kbc-x', onClick: props.onClose, 'aria-label': t('close') }, '×')),
              step === 'paste'
                ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                  h('div', { className: 'kbc-body', 'data-kb': 'join-intro' }, t('joinIntro')),
                  h('input', {
                    type: 'text', className: 'kbc-input', value: text, autoFocus: true, autoComplete: 'off', spellCheck: false, maxLength: INVITE_INPUT_MAX,
                    placeholder: 'https://…/invitations/accept?token=…', 'aria-label': t('joinField'), 'data-kb': 'join-input', disabled: busy,
                    onChange: (e) => { setText(e.target.value); setNote('') },
                    onKeyDown: (e) => { if (e.key === 'Enter') { void check() } },
                  }),
                  h('button', { type: 'button', className: 'kbc-btn-primary', 'data-kb': 'join-check', disabled: busy || text.trim() === '', onClick: () => { void check() } }, busy === true ? t('joinChecking') : t('joinCheck')))
                : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
                  h('div', { className: 'kbc-body', 'data-kb': 'join-who' }, quotaFill(t(preview.inviter !== null ? 'joinWho' : 'joinWhoAnon'), { inviter: preview.inviter, team: preview.team, role: roleWord })),
                  preview.email !== '' ? h('div', { className: 'kbc-note', style: { marginTop: 0 }, 'data-kb': 'join-sent-to' }, quotaFill(t('joinSentTo'), { email: preview.email })) : null,
                  mismatch === true ? h('div', { className: 'kbc-note kbc-warn', style: { marginTop: 0 }, 'data-kb': 'join-mismatch' }, quotaFill(t('joinMismatch'), { invited: preview.email, email: props.email })) : null,
                  h('div', { className: 'kbc-actions' },
                    h('button', { type: 'button', className: 'kbc-btn-primary', 'data-kb': 'join-accept', disabled: busy, onClick: () => { void accept() } }, busy === true ? t('joinAccepting') : t('joinAccept')),
                    h('button', { type: 'button', className: 'kbc-btn-ghost', 'data-kb': 'join-cancel', onClick: props.onClose }, t('joinCancel')))),
              note !== '' ? h('div', { className: 'kbc-note kbc-warn', role: 'alert', 'data-kb': 'join-note', style: { marginTop: '10px' } }, note) : null,
              exit !== null
                ? h('div', { style: { marginTop: '10px' } }, h('a', { className: 'kbws-link', 'data-kb': 'join-browser', href: exit, target: '_blank', rel: 'noopener noreferrer' }, t('joinBrowser')))
                : null)))
        }

        // ── THE UNIFIED CARD MENU (30/09 rework, « Open menu » mockup)
        // Opened by clicking the workspace card. Two views: the main
        // menu, then the « Switch team » list in place. Each entry
        // rewires a REAL gesture: the profile page, the referral card and
        // the theme live in the other bundles and are triggered by
        // window events; nothing fictitious is displayed.
        const lireMaj = () => {
          try {
            const m = window.__kbUpdate
            return m !== null && m !== undefined && typeof m === 'object' && typeof m.cible === 'string' && m.cible !== '' ? m : null
          } catch (e) { return null }
        }
        // Does the update line carry a button? Only where ONE click can do the whole update: the maintenance bundle says how this install is updated (`mode`). A development
        // checkout or an unpacked archive has no such button, so its line stays the version, and the dialog explains. A PROMOTED copy (the owner's own app) has one: the host promotes the newest dev.
        const majUnClic = (m) => m !== null && m !== undefined && (m.mode === 'suite' || m.mode === 'moteur' || m.mode === 'ordinateur' || m.mode === 'promu')
        // The product's public pages, from the menus (a tab of the system browser). The help is localised: its folder is the language DSH
        // shows, among those the help is written in, else English.
        const WEBSITE_URL = 'https://kybernos.app'
        // The notification bell of the footer. With nothing to show (its popover would only say « nothing new ») it is hidden, not deleted:
        // set this to true and it is always there; whatever a plugin publishes (window.__KB_NOTIFY__, kybernos-plugin: a translation that
        // finished, say) brings it back by itself while there is something to read.
        const SHOW_BELL = false
        const HELP_LANGUAGES = ['en', 'fr', 'zh-cn', 'ar']
        const helpUrl = () => {
          let l = ''
          try { l = String(langRaw() || '').toLowerCase().replace(/_/g, '-') } catch (e) { l = '' }
          if (l === 'kybernos') l = 'fr' // the product's own French
          if (l === '') l = 'en'
          if (l === 'zh' || l === 'zh-hans' || l.indexOf('zh-hans-') === 0) l = 'zh-cn'
          if (HELP_LANGUAGES.indexOf(l) < 0) {
            const base = l.split('-')[0]
            l = base !== 'zh' && HELP_LANGUAGES.indexOf(base) >= 0 ? base : 'en'
          }
          return 'https://help.kybernos.app/' + l + '/'
        }
        const openTab = (url) => { try { window.open(url, '_blank', 'noopener,noreferrer') } catch (e) { /* popup refused */ } }
        // DSH's own Settings dialog, opened from our menus. The seam is the core plugin's (`window.__kbOpenDshSettings`: the
        // launcher's own `openSettings`, read from React, with fallbacks). Clicking the sidebar's trigger is not enough any
        // more: the first button of that area is DSH's ACCOUNT launcher, whose click opens its account popover (Settings /
        // Feedback / Sign in), not the dialog. `false` when nothing could be opened.
        const ouvrirReglagesDsh = () => {
          try {
            const seam = window.__kbOpenDshSettings
            if (typeof seam === 'function' && seam() === true) return true
          } catch (e) { /* the seam threw: the plain trigger is next */ }
          try {
            // The fallback trigger of DSH's shell (rendered when no account launcher is registered) opens a dialog, never a menu.
            const b = document.querySelector('[data-slot="sidebar.settings"] button[aria-haspopup="dialog"]') || document.querySelector('[class*="settingsArea"] button[class*="trigger"]')
            if (b !== null && b.getAttribute('aria-haspopup') !== 'menu') { b.click(); return true }
          } catch (e) { /* trigger not found: nothing breaks */ }
          return false
        }
        // ── DSH's Settings, on one page ────────────────────────────────────
        // Used by the phone panel's « Manage phones » (Remote Control) and by « Switch server » (Servers). We open DSH's Settings (the same
        // gesture as the « Settings » menu entry), then click the cell of the nav that names the page as soon as it is rendered — the panel
        // mounts asynchronously. Settings already open: we just select the cell (clicking the trigger again would close them).
        // Cell not found after ~2 s: Settings stay on their default section, never a blocking error.
        // The section is named by its label AND, when known, by its id (the React key of its cell: the same in every language).
        // `missing`: what to do when the page cannot be shown (Settings would not open, or no cell for it ever appeared).
        const ouvrirReglagesCompte = (libelleCible, cleCible, missing) => {
          const sinon = () => { if (typeof missing === 'function') missing() }
          const libelle = typeof libelleCible === 'string' ? libelleCible : ''
          const cleDe = (el) => {
            try {
              const nom = Object.keys(el).find((x) => x.indexOf('__reactFiber$') === 0)
              const k = nom === undefined ? null : el[nom].key
              return typeof k === 'string' ? k : null
            } catch (e) { return null }
          }
          const cliquerCellule = () => {
            try {
              const cellules = Array.from(document.querySelectorAll('button[class*="navCell"]'))
              const cible = cellules.find((b) => (typeof cleCible === 'string' && cleDe(b) === cleCible) || String((b.textContent || '').trim()) === libelle)
              if (cible !== undefined && cible !== null) { cible.click(); return true }
            } catch (e) { /* nav not rendered yet */ }
            return false
          }
          try {
            const nav = document.querySelector('[class*="navList"]')
            const dejaOuvert = nav !== null && nav.offsetParent !== null
            if (dejaOuvert === false && ouvrirReglagesDsh() !== true) { sinon(); return }
          } catch (e) { /* trigger not found */ }
          let essais = 0
          const tique = () => {
            essais += 1
            if (cliquerCellule() === true) return
            if (essais < 40) window.setTimeout(tique, 50)
            else sinon()
          }
          window.setTimeout(tique, 80)
        }
        // Settings › Servers: the page the Servers module registers (its cell's key is `kybernos-servers`; a DSH without that module just stays on Settings' first page).
        const openServersPage = () => ouvrirReglagesCompte('Servers', 'kybernos-servers')
        const envoyer = (nom) => { try { window.dispatchEvent(new Event('kybernos:menu:' + nom)) } catch (e) { /* Event absent */ } }
        // One entry of a menu: the menu is closed FIRST (the action may unmount it: navigation, Settings, sign-out).
        // The Appearance row is not an entry (it leaves the menu open, to show the effect at once).
        const entreeMenu = (fermer) => (cle, icone, label, action, opts) => h('button', {
          type: 'button', role: 'menuitem', 'data-kb': 'menu-' + cle,
          className: 'kbfp-mitem' + (opts !== undefined && opts.danger === true ? ' kbfp-mout' : '') + (opts !== undefined && opts.amber === true ? ' kbfp-mamber' : ''),
          onClick: (ev) => {
            if (typeof action !== 'function') return
            try { fermer() } catch (e) { /* menu already closed */ }
            action(ev)
          },
        }, icone, h('span', { className: 'kbfp-mlab' }, label),
          opts !== undefined && typeof opts.tail === 'string' ? h('span', { className: 'kbfp-mtail' }, opts.tail) : null,
          // A button-looking label at the end of the line (a span: the line itself is the button, and opens the same dialog).
          opts !== undefined && typeof opts.pill === 'string' ? h('span', { className: 'kbfp-mpill' }, opts.pill) : null,
          opts !== undefined && opts.ext === true ? h('span', { className: 'kbfp-mext', 'aria-hidden': 'true' }, h(ExtIcon, { size: 16 })) : null)
        // The light/dark segment of the menus. It follows the scheme the core plugin publishes (attribute + window event) and a
        // choice applies at once, the menu staying open.
        /** The presets « Display » offers (the Theme's list, else the two it ships). `mode` is the value kept. */
        const displayChoices = () => {
          try {
            const l = window.__KB_THEME_LOCKED__
            const d = l !== undefined && l !== null && typeof l.display === 'function' ? l.display() : null
            const ok = Array.isArray(d) ? d.filter((x) => x !== null && typeof x === 'object' && (x.mode === 'simple' || x.mode === 'complete' || x.mode === 'creator') && typeof x.name === 'string' && x.name !== '') : []
            if (ok.length > 0) return ok.map((x) => [x.mode, x.name])
          } catch (e) { /* no Theme bundle */ }
          return [['simple', 'Assistant'], ['complete', 'Work']]
        }
        /** The Theme plugin's seam (`window.__KB_THEMES__`), or null. */
        const themesSeam = () => {
          try {
            const s = window.__KB_THEMES__
            return s !== undefined && s !== null && s.v === 1 && typeof s.list === 'function' && typeof s.active === 'function' && typeof s.use === 'function' ? s : null
          } catch (e) { return null }
        }
        /** The theme worn and what a short row can offer beside it (the general themes, and a trade only while it is worn), or null without a Theme plugin that answers. */
        const themeChoices = () => {
          try {
            const seam = themesSeam()
            const worn = seam.active()
            if (typeof worn.id !== 'string' || typeof worn.name !== 'string' || worn.name === '') return null
            const items = seam.list().filter((x) => typeof x.id === 'string' && typeof x.name === 'string' && x.name !== '' && ((x.layout === undefined ? x.kind === 'general' : x.layout === true) || x.id === worn.id)).map((x) => [x.id, x.name])
            return { current: worn.id, name: worn.name, items: items, use: (id) => seam.use(id) }
          } catch (e) { return null }
        }
        // The Theme row (« menu-display »): next to Appearance, it opens the sheet the Mobile bundle keeps (`window.__KB_MODE__`, published by kybernos-mobile). Without that seam (the bundle is off) there is no row.
        // The tail names the theme on screen, or the display where there is no Theme plugin. The menu is closed first, like any entry.
        // In the phone app both settings are rows of choices (AppAppearanceRow, AppDisplayRow below).
        const displayRow = (entree) => {
          try {
            if (typeof appScreens === 'function' && appScreens() !== null) return h(AppDisplayRow, null)
            const seam = window.__KB_MODE__
            if (seam === undefined || seam === null || typeof seam.openSheet !== 'function' || typeof seam.state !== 'function') return null
            const now = seam.state()
            const mode = now.pref === 'creator' ? 'creator' : now.mode
            const themed = themeChoices()
            const named = themed !== null ? themed.name : (displayChoices().find((c) => c[0] === mode) || ['', ''])[1]
            // the tail also says Simple or Complete, the words a person looks for (recette VS-01); the name alone when it is that word already
            const level = now.mode === 'complete' ? t('menuDisplayComplete') : t('menuDisplaySimple')
            const word = named === '' ? level : (named === level ? named : named + ' · ' + level)
            return entree('display', h(DisplayIcon, { size: 18 }), t('menuDisplay'), () => { try { seam.openSheet() } catch (e) { /* the sheet is not there */ } }, { tail: word })
          } catch (e) { return null }
        }
        // The Language row: the current language by its own name. The Language plugin publishes the choices (`window.__KB_LANG_PICKER__`): beside the menu on a
        // wide screen, in its sheet from the bottom on a narrow one and in the app. Without that seam (the plugin is off) there is no row.
        const LanguageRow = (props) => {
          const boxPair = React.useState(null) // where the submenu sits; null while it is shut
          const box = boxPair[0]
          const setBox = boxPair[1]
          const rowRef = React.useRef(null)
          const subRef = React.useRef(null)
          React.useEffect(() => { if (box !== null) focusFirstItem(subRef) }, [box === null])
          const seam = window.__KB_LANG_PICKER__
          if (seam === undefined || seam === null || seam.version !== 1 || typeof seam.current !== 'function') return null
          let name = ''
          try { name = String(seam.current().name || '') } catch (e) { return null }
          const narrow = () => { try { return appScreens() !== null || window.matchMedia('(max-width: 700px), (max-height: 500px) and (pointer: coarse)').matches === true } catch (e) { return false } }
          const shut = () => { setBox(null); focusTrigger(rowRef) }
          const open = () => {
            // The menu is closed first, like any entry that opens something over the page.
            if (narrow()) { try { props.onClose() } catch (e) { /* already closed */ } try { seam.open('list') } catch (e) { /* the sheet is not there */ } return }
            if (box !== null) { setBox(null); return }
            const row = rowRef.current
            if (row === null || row === undefined) return
            const menu = typeof row.closest === 'function' ? row.closest('.kbfp-menu') : null
            setBox(subPanelSide((menu || row).getBoundingClientRect(), window.innerWidth, window.innerHeight))
          }
          const onSubKey = (ev) => {
            if (ev.key === 'Escape' || ev.key === 'ArrowLeft') { ev.preventDefault(); ev.stopPropagation(); shut(); return }
            menuKeyDown(subRef, rowRef, () => setBox(null))(ev)
          }
          return h(React.Fragment, null,
            h('button', {
              type: 'button', role: 'menuitem', 'data-kb': 'menu-language', ref: rowRef, className: 'kbfp-mitem' + (box !== null ? ' on' : ''),
              'aria-haspopup': 'menu', 'aria-expanded': box !== null ? 'true' : 'false', onClick: open,
              onKeyDown: (ev) => { if (ev.key === 'ArrowRight' && box === null && !narrow()) { ev.preventDefault(); open() } },
            }, h(TranslateIcon, { size: 18 }), h('span', { className: 'kbfp-mlab' }, t('menuLanguage')), h('span', { className: 'kbfp-mtail' }, name),
            h('span', { className: 'kbfp-mmore', 'aria-hidden': 'true' }, '\u203a')),
            box !== null && typeof seam.List === 'function'
              ? ReactDOM.createPortal(h('div', { className: 'kbfp-sub kbfp-lang', role: 'menu', 'aria-label': t('menuLanguage'), 'data-kb': 'language-submenu', ref: subRef, onKeyDown: onSubKey, style: box },
                h(seam.List, { wide: true, onClose: () => { setBox(null); props.onClose() } })), document.body)
              : null)
        }

        const AppearanceRow = () => {
          const schemaPair = React.useState(() => {
            try {
              const v = document.documentElement.getAttribute('data-kb-theme')
              return v === 'light' ? 'light' : 'dark'
            } catch (e) { return 'dark' }
          })
          const schema = schemaPair[0]
          const setSchema = schemaPair[1]
          React.useEffect(() => {
            const sur = (ev) => {
              const to = ev !== null && ev !== undefined && ev.detail !== null && ev.detail !== undefined ? ev.detail.to : null
              if (to === 'light' || to === 'dark') setSchema(to)
            }
            window.addEventListener('kybernos:theme', sur)
            return () => window.removeEventListener('kybernos:theme', sur)
          }, [])
          const choisirSchema = (to) => {
            setSchema(to)
            try { window.dispatchEvent(new CustomEvent('kybernos:menu:theme', { detail: { to: to } })) } catch (e) { /* CustomEvent absent */ }
          }
          // after the hooks: a component calls the same hooks on every render, whatever the app seam says
          if (appScreens() !== null) return h(AppAppearanceRow, null)
          return h('div', { className: 'kbfp-mitem', role: 'group', 'aria-label': t('profApparence'), 'data-kb': 'menu-appearance' },
            h(ContrastIcon, { size: 18 }),
            h('span', { className: 'kbfp-mlab' }, t('profApparence')),
            h('span', { className: 'kbfp-seg', role: 'group' },
              h('button', {
                type: 'button', 'aria-label': t('themeLight'), 'aria-pressed': schema === 'light' ? 'true' : 'false',
                className: schema === 'light' ? 'on' : '', onClick: () => choisirSchema('light'),
              }, h(SunMenuIcon, { size: 15 })),
              h('button', {
                type: 'button', 'aria-label': t('themeDark'), 'aria-pressed': schema === 'dark' ? 'true' : 'false',
                className: schema === 'dark' ? 'on' : '', onClick: () => choisirSchema('dark'),
              }, h(MoonMenuIcon, { size: 15 }))))
        }

        // <side-box:begin> where the Language submenu sits (test-cloud-client.mjs plays this block on its own)
        /** Beside the menu, bottom edges level (the account menu hangs at the foot of the window): to its right, else to its left, never outside the window. */
        const subPanelSide = (r, width, height) => {
          const w = 250
          const right = Math.round(r.right) + 6
          const left = right + w <= width - 8 ? right : Math.max(8, Math.round(r.left) - w - 6)
          const bottom = Math.max(8, Math.round(height - r.bottom))
          return { left: left + 'px', bottom: bottom + 'px', width: w + 'px', maxHeight: Math.max(200, height - bottom - 8) + 'px' }
        }
        // <side-box:end>
        // <menu-keys:begin> the keyboard contract of the two footer menus (test-cloud-client.mjs plays this block on its own)
        /** Where a key moves the focus in a menu of `count` buttons, from button `from` (-1: the focus is not on one): the new index, or -1 when the key moves nothing. */
        const menuTarget = (key, count, from) => {
          if (count < 1) return -1
          if (key === 'ArrowDown') return from < 0 || from >= count - 1 ? 0 : from + 1
          if (key === 'ArrowUp') return from <= 0 ? count - 1 : from - 1
          if (key === 'Home') return 0
          if (key === 'End') return count - 1
          return -1
        }
        // <menu-keys:end>
        const menuButtons = (menu) => Array.from(menu.querySelectorAll('button:not(:disabled)')).filter((b) => b.getClientRects().length > 0)
        /** The focus enters the menu that has just opened, on its first button. */
        const focusFirstItem = (menuRef) => { try { const m = menuRef.current; if (m !== null && m !== undefined) { const items = menuButtons(m); if (items.length > 0) items[0].focus() } } catch (e) { /* the menu is gone */ } }
        /** The focus goes back to the button that opened the menu. */
        const focusTrigger = (ref) => { try { if (ref !== undefined && ref !== null && ref.current !== null && ref.current !== undefined) ref.current.focus() } catch (e) { /* the button is gone */ } }
        /** The keydown handler of a menu element: arrows, Home and End move between its buttons; Tab closes it. (Escape is the window listener of each menu.) A key pressed in the
         *  « Switch team » panel, a React child that is not in this menu's DOM, is not ours. */
        const menuKeyDown = (menuRef, toggleRef, close) => (ev) => {
          const menu = menuRef.current
          if (menu === null || menu === undefined || menu.contains(ev.target) !== true) return
          if (ev.key === 'Tab') { ev.preventDefault(); close(); focusTrigger(toggleRef); return }
          const items = menuButtons(menu)
          const to = menuTarget(ev.key, items.length, items.indexOf(document.activeElement))
          if (to < 0) return
          ev.preventDefault()
          items[to].focus()
        }

        // ── The account menu inside the phone app (mock-up of 2026-11-26) ──
        // `null` outside the app: the menu is the web's, unchanged. Inside it (`html.kb-app`, set by kybernos-mobile), the screens the shell draws natively. The rows are the web's;
        // the style sheet below leaves out those the app does not offer, and a row that would open a web page when the shell has no screen for it (kybernos-mobile routes the others).
        const appScreens = () => {
          try {
            const root = document.documentElement
            if (root.classList === undefined || root.classList.contains('kb-app') !== true) return null
            return String(root.getAttribute('data-kbmob-caps') || '').split(' ').filter((x) => x !== '')
          } catch (e) { return null }
        }
        /** A setting drawn as a row of choices: its name, then one button per choice. */
        const choiceRow = (kb, label, items, current, pick) => h('div', { className: 'kbfp-psw', 'data-kb': kb },
          h('span', { className: 'kbfp-psw-lab' }, label),
          h('span', { className: 'kbfp-pseg', role: 'group', 'aria-label': label, 'data-many': items.length > 3 ? '' : undefined },
            items.map((it) => h('button', { type: 'button', key: it[0], 'data-value': it[0], 'aria-pressed': it[0] === current ? 'true' : 'false', onClick: () => pick(it[0]) }, it[1]))))
        // Light, Dark, System: the theme's own preference (`window.__KB_THEME_MODE__`); without that seam, the two the footer's sun and moon know.
        const AppAppearanceRow = () => {
          const read = () => {
            try { const m = typeof window.__KB_THEME_MODE__ === 'function' ? window.__KB_THEME_MODE__() : null; if (m === 'light' || m === 'dark' || m === 'system') return m } catch (e) { /* no theme seam */ }
            try { return document.documentElement.getAttribute('data-kb-theme') === 'light' ? 'light' : 'dark' } catch (e) { return 'dark' }
          }
          const pair = React.useState(read)
          React.useEffect(() => {
            const sur = () => pair[1](read())
            window.addEventListener('kybernos:theme', sur)
            return () => window.removeEventListener('kybernos:theme', sur)
          }, [])
          const seam = typeof window.__KB_THEME_MODE__ === 'function'
          const pick = (to) => {
            pair[1](to)
            try { if (seam) window.__KB_THEME_MODE__(to); else window.dispatchEvent(new CustomEvent('kybernos:menu:theme', { detail: { to: to } })) } catch (e) { /* the theme is not there */ }
          }
          const items = [['light', t('themeLight')], ['dark', t('themeDark')]].concat(seam ? [['system', t('themeSystem')]] : [])
          return choiceRow('menu-appearance', t('profApparence'), items, pair[0], pick)
        }
        // The choice, in the menu itself. With the Theme plugin it is a theme (`use`): the display, the look and the advice to Kaby move together, and a refusal is said.
        // Without it, the displays, through kybernos-mobile's seam, which reloads when the look changes. Without either there is no row.
        const AppDisplayRow = () => {
          const read = () => { try { const s = window.__KB_MODE__.state(); return s.pref === 'creator' ? 'creator' : s.mode } catch (e) { return null } }
          const pair = React.useState(read)
          const seen = React.useState(0)
          const failed = React.useState(false)
          const going = React.useState(null) // the theme asked for, until it is on or refused
          React.useEffect(() => {
            const sur = () => { pair[1](read()); seen[1]((n) => n + 1) }
            // The mode moves while a choice is still being made (it says « busy »): only a theme that changed ends the wait.
            const themeOn = () => { going[1](null); sur() }
            window.addEventListener('kb-mode-change', sur)
            window.addEventListener('kb-theme-change', themeOn)
            return () => { window.removeEventListener('kb-mode-change', sur); window.removeEventListener('kb-theme-change', themeOn) }
          }, [])
          const themed = themeChoices()
          if (themed !== null) {
            const choose = (id) => {
              if (going[0] !== null || id === themed.current) return
              failed[1](false)
              going[1](id) // pressed at once: a change of display takes a few seconds, then the page reloads
              const done = (r) => { if (r !== null && r !== undefined && r.ok === true) return; going[1](null); failed[1](true) }
              try { Promise.resolve(themed.use(id)).then(done, () => done(null)) } catch (e) { done(null) }
            }
            const row = choiceRow('menu-display', t('menuDisplay'), themed.items, going[0] !== null ? going[0] : themed.current, choose)
            return failed[0] !== true ? row : h(React.Fragment, null, row, h('p', { className: 'kbfp-pfail', role: 'alert', 'data-kb': 'menu-theme-refused' }, t('menuThemeRefused')))
          }
          const seam = window.__KB_MODE__
          if (seam === undefined || seam === null || typeof seam.set !== 'function' || pair[0] === null) return null
          const pick = (to) => { pair[1](to); try { seam.set(to) } catch (e) { /* the mode layer is gone */ } }
          return choiceRow('menu-display', t('menuDisplay'), displayChoices(), pair[0], pick)
        }
        // ── The footer's menu while NO account is connected (or while a pairing waits) ──
        // The row's gear opens it. Same structure as the connected menu: sign in (OUR device-code flow, never DSH's own « Sign
        // in »), appearance, DSH's Settings, links. DSH's Settings are reached from an entry of this menu — never from DSH's
        // account popover, which no longer shows. Drawn `fixed` on <body> (like the team switcher's sub-panel): the collapsed
        // rail is narrower than the menu and the sidebar column clips what overflows it.
        const OffMenu = (props) => {
          const posPair = React.useState(null)
          const pos = posPair[0]
          const setPos = posPair[1]
          const menuRef = React.useRef(null)
          React.useLayoutEffect(() => {
            const row = props.anchorRef.current
            if (row === null || row === undefined) return
            const r = row.getBoundingClientRect()
            const w = Math.max(Math.round(r.width), 248)
            setPos({
              left: Math.max(8, Math.min(Math.round(r.left), window.innerWidth - w - 8)),
              bottom: Math.max(8, Math.round(window.innerHeight - r.top) + 10),
              width: w,
            })
          }, [])
          React.useEffect(() => {
            const onKey = (ev) => { if (ev.key === 'Escape') { props.onClose(); focusTrigger(props.toggleRef) } }
            // The gear toggles the menu itself: closing here at mousedown would let its click reopen the menu at once.
            const dehors = (ev) => {
              const c = ev.target
              if (c !== null && typeof c.closest === 'function' && c.closest('.kbfp-menu, .kbfp-sub') !== null) return
              const gear = props.toggleRef.current
              if (gear !== null && gear !== undefined && c !== null && gear.contains(c) === true) return
              props.onClose()
            }
            window.addEventListener('keydown', onKey)
            document.addEventListener('mousedown', dehors)
            return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', dehors) }
          }, [props.onClose])
          // The menu is drawn once its position is known: the focus enters it then.
          React.useEffect(() => { if (pos !== null) focusFirstItem(menuRef) }, [pos === null])
          if (pos === null) return null
          const entree = entreeMenu(props.onClose)
          return ReactDOM.createPortal(h('div', {
            className: 'kbfp-menu kbfp-menu-off', role: 'menu', 'aria-label': t('menu'), 'data-kb': 'off-menu', ref: menuRef, onKeyDown: menuKeyDown(menuRef, props.toggleRef, props.onClose),
            style: { left: pos.left + 'px', bottom: pos.bottom + 'px', width: pos.width + 'px' },
          },
          h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-connect' },
            entree('connect', h(EnterIcon, { size: 18 }), props.pairing === true ? t('footPairingAction') : (props.ended === true ? t('footSignInAgain') : t('footConnect')), props.onConnect),
            // Creating an account: the e-mail page here when it is offered, else the server's own sign-up page (the account app), in the system browser.
            props.signupUrl !== undefined && props.signupUrl !== ''
              ? (props.onSignup !== undefined
                  ? entree('signup', h(UserIcon, { size: 18 }), t('menuSignup'), props.onSignup)
                  : entree('signup', h(UserIcon, { size: 18 }), t('menuSignup'), () => openTab(props.signupUrl.replace(/\/+$/, '') + '/account'), { ext: true }))
              : null,
            // The offers, here: they are public, and choosing one asks to sign in first.
            props.onPlans !== undefined ? entree('plans', h(UpgradeIcon, { size: 18 }), t('menuSeePlans'), props.onPlans) : null),
          h('div', { className: 'kbfp-msep' }),
          h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-account' },
            h(AppearanceRow, null),
            displayRow(entree),
            h(LanguageRow, { onClose: props.onClose }),
            entree('settings', h(GearIcon, { size: 18 }), t('menuSettingsApp'), ouvrirReglagesDsh)),
          h('div', { className: 'kbfp-msep' }),
          h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-links' },
            entree('website', h(GlobeIcon, { size: 18 }), t('menuWebsite'), () => openTab(WEBSITE_URL), { ext: true }),
            entree('help', h(HelpIcon, { size: 18 }), t('menuHelp'), () => openTab(helpUrl()), { ext: true }),
            entree('feedback', h(MsgMenuIcon, { size: 18 }), t('menuFeedback'), () => envoyer('feedback')))), document.body)
        }
        // ── Money, dates and sentences of the full pages (offers and payment, « My subscription ») ──────────────────────────────────
        const upLocale = () => { const l = lang(); return l === 'en' ? 'en-US' : l === 'fr' ? 'fr-FR' : l }
        // Amounts carry the narrow symbol (« 19 $ », not « 19 $US »).
        const pitchMoney = (amount, currency) => {
          try { return new Intl.NumberFormat(upLocale(), { style: 'currency', currency: currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 }).format(amount) } catch (e) { return amount + ' ' + currency }
        }
        /** The next level of the plan for the space whose plan is `spacePlan`, its amounts worded in the person's language; null when there is nothing to offer or the catalogue is out of reach. */
        const planPitchNow = (spacePlan) => readPlans().then((plans) => {
          if (plans === null) return null
          let region = ''
          try { const m = /[-_]([A-Za-z]{2})\b/.exec(String(navigator.language || '')); region = m !== null ? m[1].toUpperCase() : '' } catch (e) { region = '' }
          const raw = planPitch(plans, spacePlan, { fr: lang() === 'fr', region: region })
          if (raw === null) return null
          return Object.assign({}, raw, { price: raw.amount !== null && raw.currency !== null ? pitchMoney(raw.amount, raw.currency) : null })
        }).catch(() => null)
        /** The currency to start on: the euro for a French-speaking or euro-zone person when it is sold, else the dollar, else the first. */
        const upDefaultCurrency = (currencies) => {
          if (currencies.length === 0) return null
          let region = ''
          try { const m = /[-_]([A-Za-z]{2})\b/.exec(String(navigator.language || '')); region = m !== null ? m[1].toUpperCase() : '' } catch (e) { region = '' }
          if ((PITCH_EURO_REGIONS.indexOf(region) >= 0 || lang() === 'fr') && currencies.indexOf('EUR') >= 0) return 'EUR'
          if (currencies.indexOf('USD') >= 0) return 'USD'
          return currencies[0]
        }
        const kbDate = (iso, how) => {
          const d = new Date(iso)
          const parts = how === 'clock' ? { hour: '2-digit', minute: '2-digit' } : (how === 'hour' ? { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'long' })
          if (how !== 'clock' && (how === 'year' || d.getFullYear() !== new Date().getFullYear())) parts.year = 'numeric'
          try { return new Intl.DateTimeFormat(upLocale(), parts).format(d) } catch (e) { return String(iso).slice(0, 10) }
        }
        const kbWord = (v) => {
          if (v === null || typeof v !== 'object') return String(v)
          if (v.m !== undefined) return pitchMoney(Number(v.m), v.c)
          if (v.d !== undefined) return kbDate(v.d)
          if (v.t !== undefined) return kbDate(v.t, 'hour')
          if (v.y !== undefined) return kbDate(v.y, 'year')
          if (v.h !== undefined) return kbDate(v.h, 'clock')
          if (v.n !== undefined) return Number(v.n).toLocaleString(upLocale())
          return t(v.k)
        }
        /** A sentence of <subscription-words> or <pay-words>, [key, blanks], in the person's language. */
        const kbSay = (sentence) => Object.keys(sentence[1]).reduce((text, k) => text.split('{' + k + '}').join(kbWord(sentence[1][k])), t(sentence[0]))
        // ── What is left of the person's own budgets: the alert above the message box and the account menu's line read the same answers ──
        const BUDGET_EXTRA_MS = 600000
        const budgetExtras = { offers: null, sub: null }
        /** The offers and the subscription, asked only when an alert needs them, and kept ten minutes. Null when unread. */
        const budgetExtra = async (which) => {
          const kept = budgetExtras[which]
          if (kept !== null && Date.now() - kept.at < BUDGET_EXTRA_MS) return kept.value
          const r = await callLocal(which === 'offers' ? '/offers' : '/subscription', 'GET').catch(() => null)
          const value = r !== null && r !== undefined && r.ok === true ? (which === 'offers' ? r.offers : r.subscription) : null
          if (value !== null) budgetExtras[which] = { at: Date.now(), value }
          return value
        }
        /** The host's budgets when they are the person's active space's, else null (signed out, a team, an older server). */
        const readBudgets = async (fresh) => {
          const r = await callLocal(fresh === true ? '/budgets?fresh=1' : '/budgets', 'GET').catch(() => null)
          return r !== null && r !== undefined && r.ok === true && r.active === true ? r.budgets : null
        }
        const readBudgetAlert = async (fresh) => {
          const budgets = await readBudgets(fresh)
          if (budgets === null) return null
          // Nothing to say whatever is on sale: the two other reads wait.
          if (budgetAlert({ budgets, up: null, topup: null }, Date.now(), null) === null) return null
          const [offers, sub] = await Promise.all([budgetExtra('offers'), budgetExtra('sub')])
          return budgetView(budgets, offers, sub, lang(), offers !== null ? upDefaultCurrency(payCurrencies(offers)) : null)
        }
        /** A full page covers the rest: Tab stays among the controls of `inside` (the page `home`, or a question over it). */
        const keepTabInside = (ev, home, inside) => {
          if (ev.key !== 'Tab' || home === null || inside === null) return
          const all = Array.from(inside.querySelectorAll('a[href], button:not([disabled]), input:not([disabled])')).filter((el) => el.getClientRects().length > 0)
          if (all.length === 0) return
          const edge = ev.shiftKey === true ? all[0] : all[all.length - 1]
          const on = document.activeElement
          if (on !== edge && on !== home && inside.contains(on)) return
          ev.preventDefault()
          ;(ev.shiftKey === true ? all[all.length - 1] : all[0]).focus()
        }
        // ── Offers, payment and top-up: one full page (validated mock-up v6, screens 8, 9, m2, m3, g3 and m4) ──────────────────────
        // The host reads the server and opens the payment page (pay.mjs); what each screen says comes from <pay-words>. Nothing is charged here: the person pays on the
        // provider's page, and this page only asks where that payment stands. While one is open, coming back shows it (kept in this browser, without its address)
        // instead of selling it a second time.
        const payStorage = () => { try { return window.localStorage } catch (e) { return null } }
        const PayPage = (props) => {
          const signedIn = props.signedIn === true
          const [pending, setPending] = React.useState(() => (signedIn ? payRead(payStorage(), Date.now()) : null))
          const [screen, setScreen] = React.useState(() => (pending !== null ? 'wait' : props.screen))
          const [read, setRead] = React.useState({ offers: null, sub: null })
          // The month is what is offered first (owner's decision); the currency is the account's, else the person's region's.
          const [choice, setChoice] = React.useState({ interval: 'month', currency: null, amount: null, custom: '', pool: null })
          const [busy, setBusy] = React.useState('')
          const [note, setNote] = React.useState(null) // { key, bad, action: 'mine' | 'web' | null }
          const [asked, setAsked] = React.useState(false) // waiting: the person asked, and the payment is not seen yet
          const [link, setLink] = React.useState(null) // a payment page no browser could be opened for: its address, for this page only
          const [done, setDone] = React.useState(null) // { order, paid, sub }
          const [closed, setClosed] = React.useState('expired')
          // The question of a change of plan: { body, title, view (the previewed amounts) | null, error: { text, act } | null, again, applying }
          const [question, setQuestion] = React.useState(null)
          // The promotion code typed in the question of a change (owner, 2026-12-08: a 100 % code moves up a plan with nothing to pay and no card).
          const [codeText, setCodeText] = React.useState('')
          const turnRef = React.useRef(0)
          const presetRef = React.useRef(typeof props.preset === 'string' ? props.preset : null)
          const askBoxRef = React.useRef(null)
          const liveRef = React.useRef(true)
          const boxRef = React.useRef(null)
          const checkingRef = React.useRef(null)
          const quietUntilRef = React.useRef(0)
          React.useEffect(() => () => { liveRef.current = false }, [])
          React.useEffect(() => { try { boxRef.current.focus() } catch (e) { /* not focusable */ } }, [screen, asked])

          const load = React.useCallback(() => {
            setRead({ offers: null, sub: null })
            const unreached = () => ({ ok: false, error: 'network' })
            Promise.all([
              callLocal('/offers', 'GET').catch(unreached),
              signedIn ? callLocal('/subscription', 'GET').catch(unreached) : Promise.resolve({ ok: false, error: 'not_connected' }),
            ]).then((r) => { if (liveRef.current === true) setRead({ offers: r[0], sub: r[1] }) })
          }, [signedIn])
          React.useEffect(() => { load() }, [load])

          const loading = read.offers === null || read.sub === null
          const offers = !loading && read.offers.ok === true ? read.offers.offers : null
          const sub = !loading && read.sub.ok === true ? read.sub.subscription : null
          const preferred = offers !== null ? upDefaultCurrency(payCurrencies(offers)) : null
          const model = offers !== null ? payOffers(offers, signedIn, sub, choice, lang(), preferred) : null
          const top = offers !== null ? payTopup(offers, signedIn, sub, choice, preferred) : null

          const choose = (change) => setChoice((c) => Object.assign({}, c, change))
          const go = (next) => { setNote(null); setScreen(next) }
          const forget = () => { payWrite(payStorage(), null); setPending(null); setLink(null) }
          const confirmed = (paid, order) => { forget(); succeeded(paid, order) }
          const succeeded = (paid, order) => {
            setBusy('')
            setDone({ order: order, paid: paid, sub: null })
            go('done')
            // The account as the footer and the other pages show it, then what the success screen adds to it (the next payment).
            callLocal('/refresh', 'POST').catch(() => null).then(() => { try { window.dispatchEvent(new Event('kybernos-cloud:profile-changed')) } catch (e) { /* Event absent */ } })
            callLocal('/subscription', 'GET').then((r) => { if (liveRef.current === true && r.ok === true) setDone((d) => (d === null ? d : Object.assign({}, d, { sub: r.subscription }))) }).catch(() => null)
          }
          /** Where a payment page turned out to stand, when that ends the waiting. */
          const settled = (r, order) => {
            if (r.state === 'confirmed') { confirmed(r, order); return true }
            if (r.state === 'abandoned') { forget(); setClosed('expired'); go('closed'); return true }
            return false
          }
          const lost = (r) => { if (r.error !== 'not_found') return false; forget(); go('gone'); return true }
          /** A team's money is handled on the website only (`managed_on_web`): the page opens there. True when the answer said so. */
          const sentToWeb = (r) => { if (r.error !== 'managed_on_web') return false; if (signedIn) props.onWeb(); return true }
          /** A refusal in words, with the way to the website when that is where it is handled. */
          const refusal = (r) => ({ key: payErrorKey(r), bad: true, action: sentToWeb(r) ? 'web' : null })
          const check = (order, manual) => {
            // One question at a time: a press that comes while one is in the air is answered by it.
            if (checkingRef.current !== null) { if (manual) { checkingRef.current.manual = true; setBusy('check') } return }
            const turn = { manual: manual }
            checkingRef.current = turn
            if (manual) { setBusy('check'); setNote(null) }
            const answer = (r) => {
              checkingRef.current = null
              if (liveRef.current !== true) return
              if (turn.manual) setBusy('')
              if (r.ok === true) { if (!settled(r, order) && turn.manual) setAsked(true); return }
              if (lost(r)) return
              if (r.error === 'rate_limited') quietUntilRef.current = Date.now() + 30000
              if (turn.manual) setNote({ key: payErrorKey(r), bad: true })
            }
            callLocal('/billing/checkout/status?session=' + encodeURIComponent(order.session_id), 'GET').then(answer, () => answer({ ok: false, error: 'network' }))
          }
          const checkRef = React.useRef(check)
          checkRef.current = check
          // While the page waits, it asks by itself every few seconds, and at once when the person comes back to this window.
          React.useEffect(() => {
            if (screen !== 'wait' || pending === null) return undefined
            const tick = () => { if (document.visibilityState !== 'hidden' && Date.now() >= quietUntilRef.current && Date.now() <= payAsksUntil(pending)) checkRef.current(pending, false) }
            checkRef.current(pending, false)
            const timer = window.setInterval(tick, 5000)
            window.addEventListener('focus', tick)
            return () => { window.clearInterval(timer); window.removeEventListener('focus', tick) }
          }, [screen, pending === null ? '' : pending.session_id])

          /** An address the host handed back because it could open no browser: opened from here, or shown to be clicked. */
          const handed = (r) => (r.opened !== true && typeof r.url === 'string' && openHandedLink(r.url) !== true ? r.url : null)
          const buy = (key, what) => {
            if (busy !== '' || offers === null) return
            if (signedIn !== true) { props.onSignIn(); return }
            const made = payOrderFor(offers, what, screen === 'topup' && top !== null ? top.currency : model.currency, model.interval, lang())
            if (made === null) return
            setBusy(key)
            setNote(null)
            const answer = (r) => {
              if (r.ok === true) {
                const order = Object.assign({ session_id: r.session_id, expires_at: r.expires_at, at: Date.now() }, made.order)
                // Kept even when this page was closed meanwhile: its payment page is open.
                payWrite(payStorage(), order)
                if (liveRef.current !== true) return
                setLink(handed(r))
                setAsked(false)
                setBusy('')
                setPending(order)
                go('wait')
                return
              }
              if (liveRef.current !== true) return
              setBusy('')
              // The account's currency is fixed at its first purchase: show the other one.
              if (r.error === 'currency_locked' && model.other !== null) choose({ currency: model.other })
              setNote({ key: payErrorKey(r), bad: true, action: r.error === 'subscription_exists' ? 'mine' : (sentToWeb(r) || r.error === 'unsupported' || r.error === 'billing_disabled' ? 'web' : null) })
            }
            callLocal('/billing/checkout', 'POST', Object.assign({ open: true }, made.body)).then(answer, () => answer({ ok: false, error: 'network' }))
          }
          /** One call about the open payment page (open it again, close it). */
          const about = (what, path, payload, onOk) => {
            if (busy !== '' || pending === null) return
            setBusy(what)
            setNote(null)
            const answer = (r) => {
              if (liveRef.current !== true) return
              setBusy('')
              if (r.ok === true) { onOk(r); return }
              if (!lost(r)) setNote(refusal(r))
            }
            callLocal(path, 'POST', payload).then(answer, () => answer({ ok: false, error: 'network' }))
          }
          const reopen = () => about('reopen', '/billing/checkout/reopen', { session_id: pending.session_id, open: true }, (r) => {
            if (settled(r, pending)) return
            if (r.opened === undefined) { setNote({ key: 'paCantReopen', bad: true }); return }
            const here = handed(r)
            setLink(here)
            if (here === null) setNote({ key: 'paReopened', bad: false })
          })
          const cancel = () => {
            if (busy !== '' || pending === null) return
            const order = pending
            setBusy('cancel')
            setNote(null)
            const answer = (r) => {
              if (liveRef.current !== true) return
              setBusy('')
              if (r.ok === true) { forget(); setClosed('cancelled'); go('closed'); return }
              // Paid (or on its way): say so instead of cancelling.
              if (r.error === 'already_paid') { checkRef.current(order, true); return }
              if (!lost(r)) setNote(refusal(r))
            }
            callLocal('/billing/checkout/cancel', 'POST', { session_id: order.session_id }).then(answer, () => answer({ ok: false, error: 'network' }))
          }
          /** A change of plan: the amount first, nothing changes until the button of the question that shows it. */
          const preview = (body, title, again, kept) => {
            const turn = ++turnRef.current
            setNote(null)
            setQuestion({ body, title, kept: kept === true, view: null, error: null, again: again === true, applying: false })
            const answer = (r) => {
              if (liveRef.current !== true || turnRef.current !== turn) return
              if (r.ok !== true) sentToWeb(r)
              setQuestion({ body, title, kept: kept === true, view: r.ok === true ? r.preview : null, error: r.ok === true ? null : payChangeError(r, false), again: again === true, applying: false })
            }
            callLocal('/billing/change/preview', 'POST', body).then(answer, () => answer({ ok: false, error: 'network' }))
          }
          const ask = (card) => {
            if (busy !== '' || model === null) return
            const name = payName(offers.individual.levels.filter((l) => l.key === card.id)[0].names, lang())
            const same = sub.level_key === card.id
            const asked = payChangeAsk(offers, sub, card.id, model.interval)
            preview(asked.body, same ? [model.interval === 'year' ? 'paAskYear' : 'paAskMonth', { name }] : ['paAskLevel', { name }], false, asked.kept)
          }
          const apply = () => {
            if (question === null || question.view === null || question.applying) return
            const asking = question
            const seen = asking.view
            const turn = ++turnRef.current
            setQuestion(Object.assign({}, asking, { applying: true, error: null }))
            const answer = (r) => {
              if (liveRef.current !== true || turnRef.current !== turn) return
              if (r.ok === true) { setQuestion(null); succeeded({ kind: 'change' }, { kind: 'change', name: seen.to.name, budgets: seen.to.budgets, effective_at: seen.rule === 'at_period_end' ? seen.effective_at : null }); return }
              // Too old, or dearer than what the button said: the new amount is asked, and shown before anything else.
              if (r.error === 'preview_expired' || r.error === 'price_changed') { preview(asking.body, asking.title, true, asking.kept); return }
              sentToWeb(r)
              setQuestion(Object.assign({}, asking, { applying: false, error: payChangeError(r, true) }))
            }
            const body = Object.assign({}, asking.body, { proration_date: seen.proration_date, max_charge: seen.charge_now, confirm: true })
            callLocal('/billing/change', 'POST', body).then(answer, () => answer({ ok: false, error: 'network' }))
          }
          // While the card is being charged the question stays: closing it would lose the answer.
          const closeQuestion = () => { if (question !== null && question.applying) return; turnRef.current += 1; setQuestion(null) }
          /** The provider's page, where the card is changed. */
          const openCard = () => {
            closeQuestion()
            setBusy('portal')
            setNote(null)
            const answer = (r) => {
              if (liveRef.current !== true) return
              setBusy('')
              if (r.ok !== true) { setNote(refusal(r)); return }
              const here = handed(r)
              setNote(here !== null ? { key: 'suPageHere', url: here } : { key: 'suPageOpened' })
            }
            callLocal('/billing/portal', 'POST', { open: true }).then(answer, () => answer({ ok: false, error: 'network' }))
          }
          // An alert that named a level (« Switch to Pro ») opens its question as soon as the offers are read, once.
          React.useEffect(() => {
            if (model === null || presetRef.current === null || screen !== 'offers') return
            const card = model.cards.filter((c) => c.id === presetRef.current)[0]
            presetRef.current = null
            if (card !== undefined && card.button !== null && card.button.id === 'change' && card.button.disabled !== true) ask(card)
          }, [model === null, screen])
          // The top-up screen goes back to the offers it came from; opened on its own, it closes.
          const back = () => { if (screen === 'topup' && props.screen !== 'topup') go('offers'); else props.onClose() }
          React.useEffect(() => {
            // Escape leaves the question first, then the screen.
            const onKey = (ev) => { if (ev.key !== 'Escape') return; ev.stopPropagation(); if (question !== null) closeQuestion(); else back() }
            window.addEventListener('keydown', onKey, true)
            return () => window.removeEventListener('keydown', onKey, true)
          }, [screen, props.onClose, question])
          // A question with no button of its own yet takes the focus itself.
          React.useEffect(() => { if (question !== null && question.view === null) { try { askBoxRef.current.focus() } catch (e) { /* not focusable */ } } }, [question === null ? null : (question.view === null ? 'wait' : 'read')])

          const title = (words) => h('h2', { key: 'title', id: 'kbpay-title' }, words)
          const line = (key, words, className) => h('p', { key: key, className: className === undefined ? 'kbpay-muted' : className }, words)
          const button = (kb, tone, words, onClick, disabled) => h('button', { key: kb, type: 'button', className: 'kbpay-btn', 'data-tone': tone, 'data-kb': 'pay-' + kb, disabled: busy !== '' || disabled === true, onClick: onClick }, words)
          const quiet = (kb, words, onClick) => h('button', { key: kb, type: 'button', className: 'kbpay-a', 'data-kb': 'pay-' + kb, disabled: busy !== '', onClick: onClick }, words)
          const minor = () => line('minor', t('paMinor'))
          const noteRow = () => (note === null ? null : h('div', { key: 'note', className: 'kbpay-note', 'data-bad': note.bad === true ? 'true' : 'false', 'data-kb': 'pay-note', role: note.bad === true ? 'alert' : 'status' },
            h('p', null, note.url !== undefined ? h('a', { className: 'kbpay-a', href: note.url, target: '_blank', rel: 'noopener noreferrer' }, t(note.key)) : t(note.key)),
            note.action === 'mine' ? quiet('note-mine', t('paMine'), props.onMine) : null,
            note.action === 'web' && signedIn ? quiet('note-web', t('paOnWeb'), props.onWeb) : null))
          const switchCurrency = (other) => (other === null ? null : quiet('currency', other === 'USD' ? t('paInDollars') : (other === 'EUR' ? t('paInEuros') : kbSay(['paInOther', { currency: other }])), () => choose({ currency: other })))
          const chip = (c) => h('button', { key: c.n, type: 'button', className: 'kbpay-chip', 'data-kb': 'pay-amount-' + c.n, 'aria-pressed': c.on ? 'true' : 'false', disabled: busy !== '', onClick: () => choose({ amount: c.n, custom: '' }) }, kbWord(c.price))
          /** The offers could not be read, or sell nothing here: say it, and what can still be done. */
          const unsold = (res) => h('div', { key: 'unsold', className: 'kbpay-box', 'data-kb': 'pay-unsold', 'data-error': String(res.error) },
            h('p', { role: 'alert' }, t(payErrorKey(res))),
            h('div', { className: 'kbpay-acts' },
              res.error === 'unsupported' ? null : button('retry', 'plain', t('paRetry'), load),
              signedIn ? button('web', 'main', t('paOnWeb'), props.onWeb) : null))

          const levelCard = (c) => h('section', { key: c.id, className: 'kbpay-card', 'data-kb': 'pay-card-' + c.id, 'data-free': c.free ? 'true' : 'false', 'data-first': c.first ? 'true' : 'false', 'data-current': c.current ? 'true' : 'false' },
            h('div', null, h('h3', null, kbSay(c.name)), c.tagline === null ? null : h('p', { className: 'kbpay-muted' }, kbSay(c.tagline))),
            h('div', null,
              h('p', { className: 'kbpay-price' }, h('b', null, kbWord(c.price)), c.per === null ? null : h('span', { className: 'kbpay-muted' }, ' ' + kbSay(c.per))),
              h('p', { className: 'kbpay-muted kbpay-charged' }, c.charged === null ? '' : kbSay(c.charged))),
            c.button === null ? h('div', { className: 'kbpay-nobtn' }) : h('button', {
              type: 'button', className: 'kbpay-btn', 'data-tone': c.button.tone, 'data-kb': 'pay-choose-' + c.id, disabled: busy !== '' || c.button.disabled === true,
              onClick: () => { if (c.button.id === 'start') props.onSignIn(); else if (c.button.id === 'change') ask(c); else if (c.button.id === 'buy') buy('buy:' + c.id, { level: c.id }) },
            }, busy === 'buy:' + c.id ? t('paOpening') : kbSay(c.button.label)),
            c.sizes === undefined ? null : h('div', { className: 'kbpay-sizes', role: 'group', 'aria-label': t('paPoolLevels'), 'data-kb': 'pay-sizes-' + c.id },
              c.sizes.map((z) => h('button', { key: z.key, type: 'button', className: 'kbpay-chip', 'data-kb': 'pay-size-' + z.key, 'aria-pressed': z.on ? 'true' : 'false', disabled: busy !== '', onClick: () => choose({ pool: z.key }) }, kbWord(z.budget)))),
            h('ul', null, c.features.map((f, i) => h('li', { key: i, 'data-main': f.note === null ? undefined : 'true' }, h('span', null, kbSay(f.line)), f.note === null ? null : h('small', null, kbSay(f.note))))))

          const offersScreen = () => {
            if (loading) return [title(t('paTitle')), h('p', { key: 'loading', className: 'kbpay-muted', role: 'status', 'data-kb': 'pay-loading' }, t('paLoading'))]
            if (offers === null) return [title(t('paTitle')), unsold(read.offers)]
            if (model.selling !== true && model.more === null) return [title(t('paTitle')), unsold({ error: offers.sells === true ? 'unsupported' : 'billing_disabled' })]
            return [
              title(t('paTitle')),
              model.intervals.length > 1 ? h('div', { key: 'seg', className: 'kbpay-seg', role: 'group', 'aria-label': t('paPeriod') }, model.intervals.map((iv) => h('button', { key: iv, type: 'button', 'data-kb': 'pay-' + iv, 'aria-pressed': iv === model.interval ? 'true' : 'false', onClick: () => choose({ interval: iv }) },
                t(iv === 'year' ? 'paYearly' : 'paMonthly'), iv === 'year' && model.saving !== null ? h('span', { className: 'kbpay-save' }, kbSay(['paSaving', { pct: model.saving }])) : null))) : null,
              model.freeLine === null ? null : h('div', { key: 'freeline', className: 'kbpay-freeline', 'data-kb': 'pay-freeline' }, h('p', { className: 'kbpay-muted' }, kbSay(model.freeLine)), model.who === 'out' ? quiet('freeline-start', t('paFreeStart'), props.onSignIn) : null),
              minor(),
              model.notice === null ? null : h('div', { key: 'notice', className: 'kbpay-note', 'data-kb': 'pay-notice', role: 'status' }, h('p', null, kbSay(model.notice.line)), model.notice.mine ? quiet('notice-mine', t('paMine'), props.onMine) : null),
              noteRow(),
              model.cards.length === 0 ? null : h('div', { key: 'cards', className: 'kbpay-cards', 'data-count': String(model.cards.length) }, model.cards.map(levelCard)),
              model.more === null ? null : h('section', { key: 'more', className: 'kbpay-more', 'data-kb': 'pay-more' },
                h('div', { className: 'kbpay-moretext' }, h('h3', null, t('paMore')), h('p', { className: 'kbpay-muted' }, kbSay(model.more.rate))),
                h('div', { className: 'kbpay-chips', role: 'group', 'aria-label': t('paAmount') },
                  model.more.chips.map(chip),
                  h('button', { type: 'button', className: 'kbpay-chip', 'data-kb': 'pay-other', disabled: busy !== '', onClick: () => go('topup') }, t('paOther')),
                  button('add', 'line', busy === 'topup' ? t('paOpening') : t('paAdd'), () => buy('topup', { quantity: model.more.amount })))),
              h('div', { key: 'foot', className: 'kbpay-foot' },
                model.selling ? line('included', t('paIncluded')) : null,
                model.selling ? line('renews', t('paRenews')) : null,
                h('p', { className: 'kbpay-muted' }, model.tax === null ? null : kbSay(model.tax), model.tax !== null && model.other !== null ? ' · ' : null, switchCurrency(model.other))),
            ]
          }
          const topupScreen = () => {
            if (loading) return [title(t('paTopTitle')), h('p', { key: 'loading', className: 'kbpay-muted', role: 'status', 'data-kb': 'pay-loading' }, t('paLoading'))]
            if (offers === null) return [title(t('paTopTitle')), unsold(read.offers)]
            if (top === null) return [title(t('paTopTitle')), h('div', { key: 'none', className: 'kbpay-box', 'data-kb': 'pay-unsold' }, h('p', { role: 'alert' }, t('paNoTopupSale')), signedIn ? h('div', { className: 'kbpay-acts' }, button('web', 'main', t('paOnWeb'), props.onWeb)) : null)]
            const label = kbSay(['paCustom', top.bounds])
            return [
              title(t('paTopTitle')),
              line('text', [kbSay(top.text), kbSay(top.when), top.valid === null ? '' : kbSay(top.valid)].join(' ').trim()),
              h('form', { key: 'form', className: 'kbpay-form', onSubmit: (ev) => { ev.preventDefault(); if (top.quantity !== null) buy('topup', { quantity: top.quantity }) } },
                h('div', { className: 'kbpay-chips', role: 'group', 'aria-label': t('paAmount') }, top.chips.map(chip)),
                h('input', { type: 'text', inputMode: 'numeric', autoComplete: 'off', className: 'kbpay-input', 'data-kb': 'pay-custom', value: choice.custom, placeholder: label, 'aria-label': label, 'aria-invalid': top.bad ? 'true' : 'false', onChange: (ev) => { setNote(null); choose({ custom: String(ev.target.value).slice(0, 12) }) } }),
                top.bad ? h('p', { className: 'kbpay-err', role: 'alert', 'data-kb': 'pay-custom-bad' }, kbSay(['paCustomBad', top.bounds])) : null,
                minor(),
                noteRow(),
                h('button', { type: 'submit', className: 'kbpay-btn', 'data-tone': 'main', 'data-kb': 'pay-pay', disabled: busy !== '' || top.quantity === null }, busy === 'topup' ? t('paOpening') : (top.total !== null ? kbSay(['paPay', { price: top.total }]) : t('paPayPlain')))),
              line('stripe', t('paStripe')),
              top.other === null ? null : h('p', { key: 'currency' }, switchCurrency(top.other)),
            ]
          }
          const openLink = () => (link === null ? null : h('a', { key: 'open', className: 'kbpay-btn', 'data-tone': 'line', 'data-kb': 'pay-open', href: link, target: '_blank', rel: 'noopener noreferrer' }, t('paOpenPage')))
          const waitScreen = () => {
            if (pending === null) return []
            if (asked) {
              return [
                h('div', { key: 'spin', className: 'kbpay-spin', 'aria-hidden': 'true' }),
                title(t('paNotYetTitle')),
                line('text', t('paNotYetText')),
                line('once', t('paNotYetOnce'), 'kbpay-strong'),
                noteRow(),
                openLink(),
                button('check', 'main', busy === 'check' ? t('paChecking') : t('paCheckAgain'), () => check(pending, true)),
                button('reopen', 'plain', t('paReopenPay'), reopen),
                quiet('leave', t('close'), props.onClose),
              ]
            }
            const words = payOrderWords(pending)
            return [
              title(t('paWaitTitle')),
              line('opened', t(link === null ? 'paWaitOpened' : 'paWaitHere')),
              line('nothing', t('paWaitNothing'), 'kbpay-strong'),
              openLink(),
              h('div', { key: 'order', className: 'kbpay-box', 'data-kb': 'pay-order' }, h('p', { className: 'kbpay-strong' }, kbSay(words.title)), h('p', { className: 'kbpay-muted' }, kbSay(words.line))),
              minor(),
              noteRow(),
              button('check', 'main', busy === 'check' ? t('paChecking') : t('paCheck'), () => check(pending, true)),
              h('div', { key: 'links', className: 'kbpay-links' }, quiet('reopen', t('paReopen'), reopen), quiet('cancel', busy === 'cancel' ? t('paCancelling') : t('paCancel'), cancel)),
              line('small', t('paOnce'), 'kbpay-small'),
            ]
          }
          const doneScreen = () => {
            const words = payDone(done.order, done.paid, done.sub)
            return [
              h('div', { key: 'tick', className: 'kbpay-tick', 'aria-hidden': 'true' }, '✓'),
              title(kbSay(words.title)),
              words.rows.length === 0 ? null : h('dl', { key: 'rows', className: 'kbpay-box kbpay-rows', 'data-kb': 'pay-rows' }, words.rows.map((r) => h('div', { key: r.id, 'data-row': r.id }, h('dt', null, kbSay(r.name)), h('dd', null, kbSay(r.value))))),
              words.note === null ? null : line('note', kbSay(words.note)),
              button('done', 'main', t('paDoneBack'), props.onClose),
              quiet('see', t('paDoneSee'), props.onMine),
            ]
          }
          const endScreen = () => (screen === 'gone'
            ? [title(t('paGoneTitle')), line('text', t('paGoneText')), button('mine', 'main', t('paMine'), props.onMine), quiet('offers', t('paSeeOffers'), () => { go('offers'); load() })]
            : [title(t('paClosedTitle')), line('text', t(closed === 'cancelled' ? 'paCancelledText' : 'paClosedText')), button('offers', 'main', t('paSeeOffers'), () => { go('offers'); load() })])

          /** The question over the offers: what the change costs and does, then one of two buttons. */
          const questionBox = () => {
            if (question === null || screen !== 'offers') return null
            const q = question
            const words = q.view !== null ? payChange(q.view, read.sub !== null && read.sub.ok === true ? read.sub.card : null, q.kept) : null
            const shut = (kb, tone, label, onClick, focus) => h('button', { key: kb, type: 'button', className: 'kbpay-btn', 'data-tone': tone, 'data-kb': 'pay-ask-' + kb, disabled: q.applying, autoFocus: focus === true, onClick: onClick }, label)
            const choice = (c, tone) => (c === null ? null : shut(c.id, tone, c.id === 'apply' && q.applying ? t('paChanging') : kbSay(c.label), c.id === 'apply' ? apply : (c.id === 'look' ? props.onMine : closeQuestion), c.id === 'keep'))
            const withoutCode = () => { const b = Object.assign({}, q.body); delete b.promotion_code; return b }
            const fix = { retry: ['paRetry', () => preview(q.error !== null && q.body.promotion_code !== undefined ? withoutCode() : q.body, q.title, false, q.kept)], card: ['paChCard', openCard], web: ['paOnWeb', props.onWeb], look: ['paChLook', props.onMine], reload: ['paSeeOffers', () => { closeQuestion(); load() }] }
            let inside
            if (q.error !== null) {
              const how = q.error.act !== null ? fix[q.error.act] : null
              inside = [h('p', { key: 'error', className: 'kbpay-askerr', role: 'alert', 'data-kb': 'pay-ask-error' }, kbSay(q.error.text)), how === null ? null : shut(q.error.act, 'main', t(how[0]), how[1]), shut('close', 'plain', t('close'), closeQuestion, true)]
            } else if (words === null) {
              inside = [h('p', { key: 'wait', className: 'kbpay-muted', role: 'status' }, t('paCalculating')), shut('close', 'plain', t('close'), closeQuestion)]
            } else {
              inside = [
                q.again ? h('p', { key: 'again', className: 'kbpay-strong', role: 'status', 'data-kb': 'pay-ask-again' }, t('paRecalc')) : null,
                words.rows.length === 0 ? null : h('dl', { key: 'rows', className: 'kbpay-box kbpay-rows' }, words.rows.map((r) => h('div', { key: r.id, 'data-row': r.id }, h('dt', null, kbSay(r.name)), h('dd', null, kbSay(r.value))))),
                words.notes.map((n) => h('p', { key: n[0], className: 'kbpay-muted' }, kbSay(n))),
                words.minor ? minor() : null,
                // A code can be typed where something is charged now: the amount is worked out again with it before the button.
                words.rule === 'charged_now' ? h('div', { key: 'code', className: 'kbpay-code', 'data-kb': 'pay-code' },
                  h('input', { type: 'text', autoComplete: 'off', className: 'kbpay-input', 'data-kb': 'pay-code-input', maxLength: 64, value: codeText, placeholder: t('paCodeLabel'), 'aria-label': t('paCodeLabel'), disabled: q.applying, onChange: (ev) => setCodeText(String(ev.target.value).slice(0, 64)) }),
                  shut('code', 'plain', t('paCodeApply'), () => { const code = codeText.trim(); if (code !== '') preview(Object.assign({}, q.body, { promotion_code: code }), q.title, false, q.kept) })) : null,
                choice(words.main, 'main'),
                choice(words.other, 'plain'),
              ]
            }
            return h('div', { className: 'kbpay-veil', onClick: (ev) => { if (ev.target === ev.currentTarget) closeQuestion() } },
              h('div', { className: 'kbpay-ask', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'kbpay-ask-title', 'data-kb': 'pay-ask', 'data-rule': words !== null ? words.rule : undefined, ref: askBoxRef, tabIndex: -1 },
                h('h3', { id: 'kbpay-ask-title' }, words !== null ? kbSay(words.title) : kbSay(q.title)),
                inside))
          }
          const body = screen === 'offers' ? offersScreen() : (screen === 'topup' ? topupScreen() : (screen === 'wait' ? waitScreen() : (screen === 'done' && done !== null ? doneScreen() : endScreen())))
          return onBody(h('div', { className: 'kbpay', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kbpay-title', 'data-kb': 'upgrade-dialog', 'data-screen': asked && screen === 'wait' ? 'notyet' : screen, ref: boxRef, tabIndex: -1, onKeyDown: (ev) => keepTabInside(ev, boxRef.current, question !== null && askBoxRef.current !== null ? askBoxRef.current : boxRef.current) },
            screen === 'topup'
              ? h('button', { type: 'button', className: 'kbpay-x kbpay-back', onClick: back, 'aria-label': t('paBack'), 'data-kb': 'pay-back' }, h('span', { 'aria-hidden': 'true' }, '←'))
              : h('button', { type: 'button', className: 'kbpay-x', onClick: props.onClose, 'aria-label': t('close'), 'data-kb': 'upgrade-close' }, '✕'),
            h('div', { className: 'kbpay-page', 'data-column': screen === 'offers' ? 'false' : 'true' }, body),
            questionBox()))
        }
        // « My subscription » (approved screens 27, 28 and 33 to 35): one full page. The host reads the server (subscription.mjs); the words and what
        // is offered come from `subscriptionModel`. Offers and added budget are PayPage's; changing plan and deleting the account still open the website.
        const SubscriptionPage = (props) => {
          const [data, again] = useAccountRead('/subscription')
          const [ask, setAsk] = React.useState(props.stop === true)
          const [busy, setBusy] = React.useState('')
          const [note, setNote] = React.useState(null)
          const liveRef = React.useRef(true)
          const boxRef = React.useRef(null)
          React.useEffect(() => () => { liveRef.current = false }, [])
          React.useEffect(() => { try { boxRef.current.focus() } catch (e) { /* not focusable */ } }, [])
          React.useEffect(() => {
            // Escape leaves the question first, then the page.
            const onKey = (ev) => { if (ev.key !== 'Escape') return; ev.stopPropagation(); if (ask === true) setAsk(false); else props.onClose() }
            window.addEventListener('keydown', onKey, true)
            return () => window.removeEventListener('keydown', onKey, true)
          }, [ask, props.onClose])
          // The page (or the question over it) covers the rest: Tab stays inside.
          const keepTab = (ev) => keepTabInside(ev, boxRef.current, ask === true && boxRef.current !== null ? boxRef.current.querySelector('.kbmysub-ask') : boxRef.current)
          const say = kbSay

          const view = data !== null && data.ok === true && data.subscription !== undefined ? data : null
          const model = view !== null ? subscriptionModel(view, Date.now()) : null
          const toWeb = () => openOnWeb('plan', view !== null ? view.workspace_id : undefined)
          const send = (what, path, payload) => {
            if (busy !== '') return
            setBusy(what)
            setNote(null)
            const failed = (res) => { setBusy(''); setAsk(false); setNote({ key: subErrorKey(res), bad: true }); if (res !== null && res !== undefined && res.error === 'managed_on_web') toWeb() }
            callLocal(path, 'POST', payload).then((r) => {
              if (liveRef.current !== true) return
              if (r === null || r === undefined || r.ok !== true) { failed(r); return }
              setBusy('')
              setAsk(false)
              if (what === 'portal') {
                // A host that could not open a browser hands the address back.
                const here = r.opened !== true && typeof r.url === 'string' && openHandedLink(r.url) !== true
                setNote(here ? { key: 'suPageHere', url: r.url } : { key: 'suPageOpened' })
                return
              }
              again()
              try { window.dispatchEvent(new Event('kybernos-cloud:profile-changed')) } catch (e) { /* Event absent */ }
            }).catch(() => { if (liveRef.current === true) failed({ error: 'network' }) })
          }
          const press = (id) => {
            if (id === 'plans' || id === 'change') { props.onPlans('offers'); return }
            if (id === 'budget') { props.onPlans('topup'); return }
            if (id === 'card' || id === 'invoices') { send('portal', '/billing/portal', { open: true }); return }
            if (id === 'resume') { send('resume', '/subscription/resume', {}); return }
            if (id === 'stop') { setNote(null); setAsk(true); return }
            toWeb()
          }
          const button = (kb, tone, words, onClick) => h('button', { key: kb, type: 'button', className: 'kbmysub-btn', 'data-tone': tone, 'data-kb': 'sub-' + kb, disabled: busy !== '', onClick: onClick }, words)

          let body
          if (data === null) body = h('p', { className: 'kbmysub-muted', role: 'status', 'data-kb': 'sub-loading' }, t('suLoading'))
          else if (view === null) {
            body = h('div', { className: 'kbmysub-card', 'data-kb': 'sub-error', 'data-error': String(data.error) },
              h('p', { role: 'alert' }, t(subErrorKey(data))),
              h('div', { className: 'kbmysub-acts' },
                data.error === 'unsupported' ? null : button('retry', 'plain', t('retry'), again),
                button('web', 'main', t('suOpenWeb'), toWeb)))
          } else {
            const banner = model.banner === null ? null : h('div', { key: 'banner', className: 'kbmysub-banner', 'data-kind': model.banner.kind, 'data-kb': 'sub-banner' },
              h('div', null, h('p', { className: 'kbmysub-strong' }, say(model.banner.title)), model.banner.text === null ? null : h('p', { className: 'kbmysub-muted' }, say(model.banner.text))),
              model.banner.action !== null ? button(model.banner.action.id === 'card' ? 'banner-card' : model.banner.action.id, 'main', say(model.banner.action.label), () => press(model.banner.action.id)) : null)
            const plan = h('section', { key: 'plan', className: 'kbmysub-card', 'data-kb': 'sub-plan' },
              h('h3', null, say(model.title)),
              model.line !== null ? h('p', { className: 'kbmysub-muted' }, say(model.line)) : null,
              model.buttons.length > 0 ? h('div', { className: 'kbmysub-acts' }, model.buttons.map((b) => button(b.id, b.tone, say(b.label), () => press(b.id)))) : null)
            const use = model.usage
            const usage = use === null ? null : h('section', { key: 'usage', className: 'kbmysub-card', 'data-kb': 'sub-usage' },
              h('h3', null, t('suUsage')),
              use.unread === true ? h('p', { className: 'kbmysub-muted' }, t('suUsageUnread'))
                : (use.lines.length === 0 ? h('p', { className: 'kbmysub-muted' }, t('suNoBudget')) : (use.monthly === true ? h('p', { className: 'kbmysub-muted' }, t('suUsageSub')) : null)),
              use.lines.map((l) => h('div', { key: l.id, className: 'kbmysub-use', 'data-kb': 'sub-use-' + l.id, 'data-level': l.level },
                h('div', { className: 'kbmysub-usehead' }, h('span', { className: 'kbmysub-strong' }, say(l.name)), h('span', { className: 'kbmysub-muted' }, say(l.value))),
                l.percent === null ? null : h('div', { className: 'kbmysub-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': l.percent, 'aria-label': say(l.name) + ' · ' + say(l.value) }, h('i', { style: { width: l.percent + '%' } })),
                l.note !== null ? h('p', { className: 'kbmysub-muted' }, say(l.note)) : null)))
            const row = (id, title, text, label, onClick) => h('div', { key: id, className: 'kbmysub-row' },
              h('div', null, h('p', null, title), text !== null ? h('p', { className: 'kbmysub-muted' }, text) : null),
              button(id, 'plain', label, onClick))
            const rows = model.rows.map((r) => row(r.id, say(r.title), r.text !== null ? say(r.text) : null, say(r.button), () => press(r.id)))
            if (model.store === true) rows.push(row('delete', t('suDelete'), t(view.subscription.managed_by === 'app_store' ? 'suDeleteStoreApple' : 'suDeleteStoreGoogle'), t('suDeleteButton'), toWeb))
            // Bought in a store, deleting is a row of its own; otherwise a quiet link, under the rows when there are any.
            const leave = model.store === true ? null : h('button', { type: 'button', className: 'kbmysub-link', 'data-kb': 'sub-delete', onClick: toWeb }, t('suDelete'))
            body = [banner, h('div', { key: 'cols', className: 'kbmysub-cols' },
              h('div', { className: 'kbmysub-col' }, plan, usage, rows.length === 0 ? leave : null),
              rows.length === 0 ? null : h('div', { className: 'kbmysub-col' },
                h('section', { className: 'kbmysub-card kbmysub-rows', 'data-kb': 'sub-rows' }, rows),
                leave))]
          }

          let question = null
          if (ask === true && view !== null && view.subscription.actions.stop === true) {
            const words = subStopWords(view.subscription)
            question = h('div', { className: 'kbmysub-veil', onClick: (ev) => { if (ev.target === ev.currentTarget) setAsk(false) } },
              h('div', { className: 'kbmysub-ask', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'kbmysub-ask-title', 'data-kb': 'sub-ask' },
                h('h3', { id: 'kbmysub-ask-title' }, say(words.title)),
                h('ul', null, words.points.map((p) => h('li', { key: p[0] }, say(p)))),
                button('stop-yes', 'main', t('suStopYes'), () => send('stop', '/subscription/stop', { confirm: true })),
                // Keeping is where the focus goes: Enter never stops by itself.
                h('button', { type: 'button', className: 'kbmysub-btn', 'data-tone': 'plain', 'data-kb': 'sub-keep', autoFocus: true, onClick: () => setAsk(false) }, say(words.keep))))
          }

          return onBody(h('div', { className: 'kbmysub', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'kbmysub-title', 'data-kb': 'subscription', ref: boxRef, tabIndex: -1, onKeyDown: keepTab },
            h('button', { type: 'button', className: 'kbmysub-x', onClick: props.onClose, 'aria-label': t('close'), 'data-kb': 'sub-close' }, '✕'),
            h('div', { className: 'kbmysub-page' },
              h('h2', { id: 'kbmysub-title' }, t('suTitle')),
              note !== null ? h('p', { className: note.bad === true ? 'kbmysub-err' : 'kbmysub-muted', role: note.bad === true ? 'alert' : 'status', 'data-kb': 'sub-note' },
                note.url !== undefined ? h('a', { className: 'kbmysub-a', href: note.url, target: '_blank', rel: 'noopener noreferrer' }, t(note.key)) : t(note.key)) : null,
              body),
            question))
        }
        const UserMenu = (props) => {
          React.useEffect(() => {
            const onKey = (ev) => { if (ev.key === 'Escape') { props.onClose(); focusTrigger(props.toggleRef) } }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [props.onClose])
          const popRef = React.useRef(null)
          React.useEffect(() => { focusFirstItem(popRef) }, [])
          React.useEffect(() => {
            const dehors = (ev) => {
// The « Switch team » sub-panel lives in a PORTAL on
                        // <body>: it is NOT a descendant of the menu, but a click
                        // inside it is not an « outside » click. Without this clause, the
                        // mousedown closed the menu BEFORE the click — switching and
                        // creating a workspace never fired (measured 30/09 evening).
                        const c = ev.target
                        if (c !== null && typeof c.closest === 'function' && c.closest('.kbfp-menu, .kbfp-sub') !== null) return
                        // The card's button TOGGLES the menu itself (onClick): if it closes here on
                        // mousedown, the next click reopens it at once — hence a menu that « won't close ».
                        if (c !== null && typeof c.closest === 'function' && c.closest('.kbfp-cardmain') !== null) return
                        const n = popRef.current
                        if (n !== null && n !== undefined && n.contains(c) !== true) props.onClose()
                        }
            document.addEventListener('mousedown', dehors)
            return () => document.removeEventListener('mousedown', dehors)
          }, [props.onClose])

          const st = props.state !== undefined && props.state !== null ? props.state : {}
          const user = st.user !== undefined && st.user !== null ? st.user : {}
          const vueEspace = espaceActifVue(st, t)
          const entry = espaceActifEntry(st)
          const planInfo = planDeEspace(st, user)
          const plan = planNameOf(st, user, t)
          // Up to INLINE_SPACES_MAX spaces the list is the top of this menu; from one more the top row stays « Switch team » and opens it in a panel.
          const mode = spacesMenuMode(Array.isArray(st.workspaces) ? st.workspaces.length : 0)
          // The catalogue says whether the plan is the top one; until it is read (or when the server does not answer) nothing proves it is, and the entry stays.
          const cataloguePair = React.useState(() => (plansMemo !== null ? plansMemo.plans : null))
          const catalogue = cataloguePair[0]
          const setCatalogue = cataloguePair[1]
          React.useEffect(() => {
            let on = true
            void readPlans().then((p) => { if (on === true && p !== null) setCatalogue(p) })
            return () => { on = false }
          }, [])
          // What the rows add to the list of spaces (each one's usage, a team's head count, the personal plan's name): read from the host when the menu opens. A failed read leaves the
          // rows with what they already have (name, role): they just say less.
          const summaryPair = React.useState(null)
          const summary = summaryPair[0]
          const setSummary = summaryPair[1]
          React.useEffect(() => {
            let on = true
            callLocal('/spaces/summary', 'GET').then((r) => { if (on === true && r !== null && r !== undefined && r.ok === true) setSummary(quotaStamp(r)) }).catch(() => null)
            return () => { on = false }
          }, [])
          // « Upgrade »: a plan that is not Free (Free has its pill), that has something above it. A person's own plan opens the offers here; a team's is managed on the website,
          // where the page can open (on a hosted DSH the host is not the person's machine and the single-use link refuses a page-started navigation).
          const teamCard = planSpaceIsTeam(entry)
          const upgradeEntry = planInfo.free !== true && planIsTop(st.space_plan, catalogue) !== true
            && (teamCard ? typeof props.onUpgradePage === 'function' && loopbackHost(pageHost()) : typeof props.onUpgrade === 'function')
          const inApp = appScreens() !== null

          const switchPair = React.useState(false)
          const switchOpen = switchPair[0]
          const setSwitchOpen = switchPair[1]
          // Sub-panel position: read from the menu's RECT when it opens,
          // set as fixed (body portal) — the sidebar column clips any
          // absolute child that overflows its width.
          const posPair = React.useState(null)
          const subPos = posPair[0]
          const setSubPos = posPair[1]
          // Collapsed rail: the menu leaves the column (see railMenuBox). Read from the card when it renders: the card does not move while the menu is open.
          // A phone (the app's drawer, a narrow window) takes the same way out: the sidebar column is a fixed box of its own, and a menu left inside it can never rise over what the page
          // draws on <body> (the dimmed page behind a sheet, the sheet layer of the phone app); measured on a phone, the menu stayed under the dim and the drawer went with it.
          const phoneBox = (() => { try { return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 700px), (max-height: 500px) and (pointer: coarse)').matches === true } catch (e) { return false } })()
          const anchor = (props.narrow === true || phoneBox === true) && props.toggleRef !== undefined ? props.toggleRef.current : null
          const railBox = anchor !== null && anchor !== undefined ? railMenuBox(anchor.getBoundingClientRect(), window.innerWidth, window.innerHeight) : null
          React.useEffect(() => {
            if (switchOpen !== true) { setSubPos(null); return undefined }
            const m = popRef.current
            if (m !== null && m !== undefined) {
              const r = m.getBoundingClientRect()
              setSubPos(subPanelBox(r, window.innerWidth))
            }
            return undefined
          }, [switchOpen === true])
          // Update available: published by kybernos-maintenance
          // (`window.__kbUpdate` + `kybernos:update` event, null = up to date).
          const majPair = React.useState(() => lireMaj())
          const maj = majPair[0]
          const setMaj = majPair[1]
          React.useEffect(() => {
            const sur = () => setMaj(lireMaj())
            window.addEventListener('kybernos:update', sur)
            return () => window.removeEventListener('kybernos:update', sur)
          }, [])
          // Closing on an ENTRY click lives in `entreeMenu`, once for all, not in each `onClick` where it gets forgotten.
          // The Appearance segment is not an entry: it leaves the menu open.
          const entree = entreeMenu(props.onClose)

          // The plan card, by role (planCardModel): a team shows its pool and the person's own windows as bars, an owner or admin also gets « Manage » (the web Team settings) and,
          // once the pool is used up, « Add credits »; a member gets neither. A personal space shows one allowance bar and, on Free, « Upgrade ». Percent and bars only, never money.
          const card = planCardModel({ space: entry, planInfo: planInfo, title: plan, facts: props.quota, t: t })
          const closeThen = (fn) => () => { try { props.onClose() } catch (e) { /* closed */ } fn() }
          // What is left of the person's own budgets, in dollars, read when the menu opens. Not in the app of a phone or tablet, which keeps its own meter.
          const budgetsPair = React.useState(null)
          React.useEffect(() => {
            if (inPhoneApp === true || inApp === true) return undefined
            let on = true
            readBudgets(false).then((b) => { if (on === true) budgetsPair[1](b) }, () => null)
            return () => { on = false }
          }, [])
          const left = card.team !== true && budgetsPair[0] !== null && typeof props.onSubscription === 'function' ? budgetLine({ budgets: budgetsPair[0] }, Date.now()) : null
          const cardAction = (id) => {
            if (id === 'manage') return h('button', { key: id, type: 'button', className: 'kbfp-mcta kbfp-mghost', 'data-kb': 'menu-plan-manage', onClick: closeThen(props.onSpace) }, t('planManage'))
            if (id === 'credits') return h('button', { key: id, type: 'button', className: 'kbfp-mcta', 'data-kb': 'menu-plan-credits', onClick: closeThen(props.onUpgradePage) }, t('planAddBudget'))
            // A team with NO plan is not upgraded, it chooses one: « Choose a plan » opens the app's plan page for it (the in-DSH table is the Free person's).
            if (id === 'choose') return h('button', { key: id, type: 'button', className: 'kbfp-mcta', 'data-kb': 'menu-plan-cta', 'data-plan': 'none', onClick: closeThen(props.onUpgradePage) }, t('planChoose'))
            return h('button', { key: id, type: 'button', className: 'kbfp-mcta', 'data-kb': 'menu-plan-cta', onClick: closeThen(props.onUpgrade) }, t('menuPlanCta'))
          }
          // A personal space draws no allowance here at all (see planCardModel): the footer's gauge and this card used to show the same « 89 % » twice. A team draws its
          // windows as bars: there are several, and the footer only shows one. The one row a personal card can still carry is a blocked payment, with no bar.
          const barGardee = card.team === true || card.rows.length > 1
          // In the app the personal card says how much of the allowance is used, as the account line under it does (the footer's gauge is not drawn there).
          const meter = inApp && card.team !== true && card.rows.length === 0 && props.quota !== null && props.quota !== undefined ? quotaMeterOf(props.quota, t) : null
          const planCard = h('div', { className: 'kbfp-mplan', 'data-kb': 'menu-plan-card', 'data-team': card.team === true ? 'true' : 'false' },
            h('div', { className: 'kbfp-mplanline' },
              h('span', { className: 'kbfp-mplanname', 'data-plan': planInfo.none === true ? 'none' : undefined }, card.title),
              meter !== null ? h('span', { className: 'kbfp-pused', 'data-kb': 'menu-plan-used' }, quotaFill(t('accountRowUsed'), { pct: meter.percent })) : null,
              card.actions.length > 0 ? h('span', { className: 'kbfp-mplanacts' }, card.actions.map(cardAction)) : null),
            meter !== null
              ? h('span', { className: 'kbfp-use kbfp-pbar', 'data-level': meter.level },
                h('span', { className: 'kbfp-usebar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': meter.percent, 'aria-label': card.title + ' · ' + quotaFill(t('accountRowUsed'), { pct: meter.percent }) }, h('span', { className: 'kbfp-usefill', style: { width: meter.percent + '%' } })))
              : null,
            card.rows.map((r, i) => h('div', { key: r.key + String(i), className: 'kbfp-mwin', 'data-kb': 'menu-plan-window', 'data-win': r.key, 'data-level': r.level, 'data-percent': r.percent !== null ? String(r.percent) : undefined, title: r.title },
              h('div', { className: 'kbfp-mwinhead' }, h('span', null, r.label), r.percent !== null ? h('span', { className: 'kbfp-usepct' }, r.percent + '%') : null),
              barGardee && r.percent !== null
                ? h('span', { className: 'kbfp-use', 'data-level': r.level },
                  h('span', { className: 'kbfp-usebar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': r.percent, 'aria-label': r.label + ' · ' + quotaFill(t('winUsed'), { pct: r.percent }) }, h('span', { className: 'kbfp-usefill', style: { width: r.percent + '%' } })))
                : null,
              h('small', { className: 'kbfp-mwinnote', 'data-full': r.full === true ? 'true' : undefined }, r.note))),
            // The plan's windows in full: the Usage page of Settings (mock-up of 2026-11-26), never a page of the server.
            left !== null
              ? h('button', { type: 'button', role: 'menuitem', className: 'kbfp-mitem kbfp-mlimits', 'data-kb': 'menu-budget', onClick: closeThen(props.onSubscription) }, h(UsageIcon, { size: 18 }), h('span', { className: 'kbfp-mlab' }, kbSay(left)))
              : (typeof props.onUsage === 'function' && props.quota !== null && props.quota !== undefined && props.quota.ok === true
                ? h('button', { type: 'button', role: 'menuitem', className: 'kbfp-mitem kbfp-mlimits', 'data-kb': 'menu-usage-limits', onClick: closeThen(props.onUsage) }, h(UsageIcon, { size: 18 }), h('span', { className: 'kbfp-mlab' }, t('menuUsageLimits')))
                : null))

          // Blocks separated by a rule: Teams (spaces, plan, team settings) ·
          // Account · Links, then Log out. An available update goes first.
          // "Security" is no longer in the menu (04/10); the plan moves up under
          // the space selector, just before "Teams settings".
          const menu = h('div', {
            className: railBox !== null ? 'kbfp-menu kbfp-menu-off' : 'kbfp-menu', ref: popRef, role: 'menu', 'aria-label': t('wsPageTitle'), onKeyDown: menuKeyDown(popRef, props.toggleRef, props.onClose),
            style: railBox !== null ? { left: railBox.left + 'px', bottom: railBox.bottom + 'px', width: railBox.width + 'px', maxHeight: railBox.maxHeight + 'px' } : undefined,
          },
            maj !== null
              ? h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-update' },
                  entree('update', h(UpdateIcon, { size: 18 }), t('menuUpdate'), () => envoyer('update'), { amber: true, pill: majUnClic(maj) ? t('menuUpdateGo') : undefined, tail: majUnClic(maj) ? undefined : (maj.kind === 'moteur' ? 'Kybernos ' : '') + (typeof maj.version === 'string' ? maj.version : maj.cible) }),
                  h('div', { className: 'kbfp-msep' }))
              : null,
            h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-teams', 'data-mode': mode },
              inApp && (Array.isArray(st.workspaces) ? st.workspaces.length : 0) < 2 ? null
              : mode === 'inline'
                ? h(SpaceList, { state: st, summary: summary, quota: props.quota, busy: props.busy, onPick: (id) => { props.onClose(); props.onPick(id) }, onCreate: props.onCreateSpace, onJoin: props.onJoinSpace })
                : h('button', {
                  type: 'button', className: 'kbfp-mhead', 'data-kb': 'menu-switch',
                  'aria-expanded': switchOpen === true ? 'true' : 'false',
                  onClick: () => setSwitchOpen(switchOpen !== true),
                },
                h('span', { className: 'kbfp-tile', 'aria-hidden': 'true', 'data-kb-hue': spaceHue(entry) !== null ? spaceHue(entry) : undefined }, vueEspace.initials),
                h('span', { className: 'kbfp-mheadtxt' },
                  h('span', { className: 'kbfp-mheadname', title: vueEspace.name }, vueEspace.name),
                  h('span', { className: 'kbfp-mheadsub' }, t('wsSwitchTitle'))),
                h(SwapIcon, { size: 14 })),
              // the rule between the list of teams and the plan card has a hook of its own: when a preset hides the teams (the phone), the rule goes with them
              mode === 'inline' ? h('div', { className: 'kbfp-msep', 'data-kb': 'menu-teams-sep' }) : null,
              planCard,
              upgradeEntry ? entree('upgrade', h(UpgradeIcon, { size: 18 }), t('menuPlanCta'), teamCard ? props.onUpgradePage : props.onUpgrade, teamCard ? { ext: true } : undefined) : null,
              // "Teams settings" = the former "Workspace settings" (same action).
              // Only in a team: a person alone has no team to set up.
              card.team === true ? entree('space-settings', h(BuildingIcon, { size: 18 }), t('menuTeamsSettings'), props.onSpace, { ext: true }) : null),
            h('div', { className: 'kbfp-msep' }),
            // V1-07 (video review): one block per family, and an arrow wherever the entry LEAVES DSH. Team settings and Upgrade
            // open the server's web console (`ouvrirAppli` → `openAccountPage`) and carry it; Account and Referral open their
            // own pages of Settings (2026-11-26) and carry none.
            h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-account' },
              typeof props.onSubscription === 'function' && card.team !== true ? entree('subscription', h(CardIcon, { size: 18 }), t('suTitle'), props.onSubscription) : null,
              entree('account', h(UserIcon, { size: 18 }), t('profCompte'), props.onAccount),
              entree('referral', h(GiftMenuIcon, { size: 18 }), t('profParrain'), props.onReferral, { amber: true })),
            typeof props.onAssets === 'function'
              ? h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-assets' },
                entree('assets', h(GlobeIcon, { size: 18 }), t('profAssets'), props.onAssets, { ext: true }))
              : null,
            // What is the account's (Account, Referral) stops here; what is the app's (Appearance, Settings) starts below the rule.
            h('div', { className: 'kbfp-msep' }),
            // Appearance is a CONTROL, not a page of the account: it gets its own block, between the account and the console.
            h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-appearance' }, h(AppearanceRow, null), displayRow(entree), h(LanguageRow, { onClose: props.onClose })),
            h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-console' },
              // DSH's own Settings (the app's): through the core plugin's seam, never through the native account popover.
              entree('settings', h(GearIcon, { size: 18 }), t('menuSettingsApp'), ouvrirReglagesDsh)),
            h('div', { className: 'kbfp-msep' }),
            h('div', { className: 'kbfp-mitems', 'data-kb': 'menu-block-links' },
              entree('website', h(GlobeIcon, { size: 18 }), t('menuWebsite'), () => openTab(WEBSITE_URL), { ext: true }),
              entree('help', h(HelpIcon, { size: 18 }), t('menuHelp'), () => openTab(helpUrl()), { ext: true }),
              entree('feedback', h(MsgMenuIcon, { size: 18 }), t('menuFeedback'), () => envoyer('feedback'))),
            h('div', { className: 'kbfp-msep' }),
            h('div', { className: 'kbfp-mitems' },
              entree('logout', h(OutIcon, { size: 18 }), t('profLogout'), props.onLogout, { danger: true })),
            // The workspace list opens NEXT TO the menu, on the right (as in the
            // mockup): the main menu STAYS OPEN — you choose, the menu's card
            // updates, the sub-panel closes by itself.
            mode === 'submenu' && switchOpen === true && subPos !== null
              ? ReactDOM.createPortal(h('div', {
                  className: 'kbfp-sub', role: 'menu', 'aria-label': t('wsSwitchTitle'),
                  style: { left: subPos.left + 'px', top: subPos.top + 'px', width: subPos.width + 'px' },
                },
                  h('div', { className: 'kbfp-msub' }, t('wsSwitchTitle')),
                  h(SwitchPanel, {
                    state: st,
                    summary: summary,
                    quota: props.quota,
                    busy: props.busy,
                    onClose: () => setSwitchOpen(false),
                    onPick: props.onPick,
                    onCreate: props.onCreateSpace,
                    onJoin: props.onJoinSpace,
                  })), document.body)
              : null)
          return railBox !== null ? ReactDOM.createPortal(menu, document.body) : menu
        }
        // ── The composer's cues in a team space ─────────────────────────────────────────────────────────────────────────────────────
        // A team space shows, where the person writes: a coloured pill on memory, a pill on the working folder (when the team has one), « Message <Team>… » in the box and
        // « What is <Team> working on? » over a new chat. The personal space has none of it. The footer publishes what it knows (the active space, its folder when the host
        // names one, whether a switch still waits on DSH); the pills live in the composer's dock and in the new chat's options row; the heading is drawn by the core plugin, which
        // asks `window.__KB_SPACE_CUE__` (null outside a team space and while a switch waits) and listens to `kybernos:space-cue`; the placeholder is DSH's own text node, set here.
        const cueStore = { space: null, folder: null, switching: false, hear: new Set() }
        const cueNow = () => (cueStore.switching === true ? null : spaceCueOf(cueStore.space, cueStore.folder, t))
        const cueSet = (space, folder, switching) => {
          cueStore.space = space
          cueStore.folder = typeof folder === 'string' ? folder : null
          cueStore.switching = switching === true
          cueStore.hear.forEach((fn) => { try { fn() } catch (e) { /* a listener that is gone */ } })
          try { window.dispatchEvent(new Event('kybernos:space-cue')) } catch (e) { /* Event absent */ }
        }
        const CuePills = () => {
          const bump = React.useState(0)[1]
          React.useEffect(() => {
            const fn = () => bump((n) => n + 1)
            cueStore.hear.add(fn)
            return () => { cueStore.hear.delete(fn) }
          }, [])
          const space = cueStore.space
          if (space === null || spaceIsPersonal(space)) return null
          // While a switch waits on DSH the pill says so: the team it names is not billed yet.
          if (cueStore.switching === true) return h('div', { className: 'kbcue', 'data-kb': 'space-cue' }, h('span', { className: 'kbcue-pill', 'data-kb': 'cue-switching', 'data-kb-hue': spaceHue(space) !== null ? spaceHue(space) : undefined }, t('spaceSwitching')))
          const cue = cueNow()
          if (cue === null) return null
          return h('div', { className: 'kbcue', 'data-kb': 'space-cue' },
            h('span', { className: 'kbcue-pill', 'data-kb': 'cue-memory', 'data-kb-hue': cue.hue !== null ? cue.hue : undefined, title: cue.memoryTitle }, cue.memory),
            cue.folder !== null ? h('span', { className: 'kbcue-pill kbcue-folder', 'data-kb': 'cue-folder', title: cue.folder.title }, cue.folder.label) : null)
        }
        // « Message <Team>… »: the placeholder is a text node DSH draws (`[data-composer-placeholder]`) and its input carries the same words as `data-placeholder` and `aria-label`. They are
        // changed in place, in a team space only, and put back when the person leaves it. A disabled box keeps DSH's own words (« Session unavailable »…). KNOWN GAP: a plan hint
        // or a queue hint is replaced by ours in a team space too (nothing on the page tells the states of the placeholder apart); the text that was there is remembered, and put back.
        const PH_ORIG = 'data-kb-ph-orig'
        const PH_OURS = 'data-kb-ph-ours'
        const writeText = (el, text) => {
          const first = el.firstChild
          if (first !== null && first !== undefined && first.nodeType === 3 && el.childNodes.length === 1) first.nodeValue = text
          else el.textContent = text
        }
        const sweepPlaceholders = () => {
          const cue = cueNow()
          // The personal space (most people) with nothing of ours to put back: nothing to do, whatever the chat is doing to the page.
          if (cue === null && document.querySelector('[' + PH_OURS + ']') === null) return
          for (const node of document.querySelectorAll('[data-composer-placeholder]')) {
            const input = node.parentElement !== null ? node.parentElement.querySelector('[data-composer-input]') : null
            const off = input !== null && input.getAttribute('aria-disabled') === 'true'
            const next = placeholderNext({ text: node.textContent, ours: node.getAttribute(PH_OURS), orig: node.getAttribute(PH_ORIG) }, cue !== null && off !== true ? cue.placeholder : null)
            if (next === null) continue
            if (next.ours === null) { node.removeAttribute(PH_ORIG); node.removeAttribute(PH_OURS) } else { node.setAttribute(PH_ORIG, next.orig); node.setAttribute(PH_OURS, next.ours) }
            if (node.textContent !== next.text) writeText(node, next.text)
            if (input !== null) for (const name of ['data-placeholder', 'aria-label']) if (next.swap.from.indexOf(input.getAttribute(name)) >= 0) input.setAttribute(name, next.swap.to)
          }
        }
        const mountPlaceholderSweep = () => {
          let stopped = false
          let timer = null
          const later = () => { if (timer !== null) return; timer = setTimeout(() => { timer = null; if (stopped !== true) { try { sweepPlaceholders() } catch (e) { /* the box moved: DSH's own words stay */ } } }, 80) }
          let obs = null
          try { obs = new MutationObserver(later); obs.observe(document.body, { childList: true, subtree: true, characterData: true }) } catch (e) { obs = null }
          window.addEventListener('kybernos:space-cue', later)
          later()
          return () => { stopped = true; if (obs !== null) obs.disconnect(); window.removeEventListener('kybernos:space-cue', later); if (timer !== null) clearTimeout(timer) }
        }


        // ── The bottom row of the menu ─────────────────────────────────────────        // ── The bottom row of the menu ─────────────────────────────────────────
        // A single component for the three states, because the row CHANGES
        // shape: connected it shows the identity, otherwise it explains and
        // offers the gesture. The click opens the same full sheet (pairing,
        // profile, workspaces, catalogue) — no logic is duplicated here.
        const CloudFoot = () => {
          const [open, setOpen] = React.useState(false)
          const [menuOpen, setMenuOpen] = React.useState(false)
          const [notifOpen, setNotifOpen] = React.useState(false)
          // The notes plugins published for the bell (see the SHOW_BELL comment): read from the shared store, followed while mounted.
          const [notes, setNotes] = React.useState(() => { try { return window.__KB_NOTIFY__.list() } catch (e) { return [] } })
          React.useEffect(() => {
            try { setNotes(window.__KB_NOTIFY__.list()); return window.__KB_NOTIFY__.subscribe((l) => setNotes(l)) } catch (e) { return undefined }
          }, [])
          const [newOpen, setNewOpen] = React.useState(false)
          const [joinOpen, setJoinOpen] = React.useState(false)
          // Update available: an amber dot on the card tile, the discreet
          // reminder that stays visible with the menu closed (kybernos-maintenance signal).
          const [majInfo, setMajInfo] = React.useState(() => lireMaj())
          const majDispo = majInfo !== null
          React.useEffect(() => {
            const sur = () => setMajInfo(lireMaj())
            window.addEventListener('kybernos:update', sur)
            return () => window.removeEventListener('kybernos:update', sur)
          }, [])
          // Signed out (or pairing) there is no account menu to carry the "Update available" line, and the card of the launch is shown once:
          // this line stays in the footer until the update is applied (or its version is skipped). It opens the same dialog.
          const ouvrirMaj = () => { try { window.dispatchEvent(new Event('kybernos:menu:update')) } catch (e) { /* Event absent */ } }
          const ligneMaj = majInfo === null ? null : h('button', {
            type: 'button', className: 'kbf-maj', 'data-kb': 'foot-update', onClick: ouvrirMaj,
          }, h('span', { className: 'kbf-maj-dot', 'aria-hidden': 'true' }),
            h('span', { className: 'kbf-maj-t' }, t('menuUpdate')),
            h('span', { className: 'kbf-maj-v' }, (majInfo.kind === 'moteur' ? 'Kybernos ' : '') + (typeof majInfo.version === 'string' ? majInfo.version : majInfo.cible)))
          // REAL width of the slot: in a collapsed rail the row must change
          // shape, otherwise it overflows (measured: 167 px in a 60 px rail).
          const racineRef = React.useRef(null)
          const [etroit, setEtroit] = React.useState(false)
          // Two signals, never just one: the width of the RAIL (the sidebar
          // ancestor that carries an explicit width) AND the fact that our
          // content overflows this rail. Measuring our own width is not enough
          // — it is our content that imposes it (measured: a 199 px row in a
          // 60 px rail, the row went off to x = -72).
          React.useEffect(() => {
            const el = racineRef.current
            if (el === null || el === undefined || typeof ResizeObserver === 'undefined') return undefined
            const ancetreRail = () => {
              let e = el.parentElement
              let candidat = null
              while (e !== null && e !== undefined && e !== document.body) {
                const cls = String(e.className === undefined || e.className === null ? '' : e.className)
                const inline = e.getAttribute('style') === null ? '' : e.getAttribute('style')
                // DSH's rail is recognised by three things, never just one:
                // an explicit width, a collapse marker, or the footer area.
                if (inline.indexOf('width') !== -1 || /collaps/i.test(cls) || /footArea/i.test(cls)) candidat = e
                e = e.parentElement
              }
              return candidat
            }
            const lireRail = () => {
              const rail = ancetreRail()
              const largeurRail = rail !== null ? rail.getBoundingClientRect().width : 0
              const largeurNous = el.getBoundingClientRect().width
              if (largeurRail <= 0) { setEtroit(false); return }
              setEtroit(largeurRail < 140 || largeurNous > largeurRail + 8)
            }
            lireRail()
            // DSH sets its width after the fact: we read the layout once more
            // once it is in place, and listen to the two elements concerned.
            const minuteur = setTimeout(lireRail, 400)
            const ro = new ResizeObserver(lireRail)
            ro.observe(el)
            const rail = ancetreRail()
            if (rail !== null) ro.observe(rail)
            return () => { clearTimeout(minuteur); ro.disconnect() }
          }, [])
          const offRowRef = React.useRef(null)
          const gearRef = React.useRef(null)
          const cardRef = React.useRef(null)
          // Offers and payment (PayPage): null, or the screen it opens on.
          const [payScreen, setPayScreen] = React.useState(null)
          // The level whose change is asked at once (an alert's « Switch to Pro »), or null.
          const [payPreset, setPayPreset] = React.useState(null)
          const openOffersRef = React.useRef(null)
          const wantsOffersRef = React.useRef(0)
          const [subOpen, setSubOpen] = React.useState(false)
          // The plan of the active space as the account state last said it, for `pitch()` below (read at the call, never captured stale).
          const spacePlanRef = React.useRef(null)
          // The same page, for a screen that has to say « this needs a paid plan » (the Kaby page): it asks, it does not own the page.
          React.useEffect(() => {
            // `settings`: DSH's Settings on the page of the AI Providers and Models, for the limit strip's « use my own key » (true when it was asked for).
            // `pitch`: the next level of the plan for the active space, with its prices worded in the person's language (null when there is nothing to offer or the catalogue is out of reach).
            try { window.__KB_UPGRADE__ = { open: (screen, preset) => { if (openOffersRef.current !== null) openOffersRef.current(screen, preset) }, settings: () => { ouvrirReglagesCompte('AI Providers and Models', 'kybernos-models'); return true }, pitch: () => planPitchNow(spacePlanRef.current) } } catch (e) { /* no window */ }
            return () => { try { delete window.__KB_UPGRADE__ } catch (e) { /* gone */ } }
          }, [])
          // A one-line notice above the footer (a page that could not be opened): it goes by itself.
          const [flash, setFlash] = React.useState('')
          // The notice of a server that does not answer carries « Switch server » (and stays a little longer: there is something to press).
          const [flashSwitch, setFlashSwitch] = React.useState(false)
          // A notice that carries ONE action of its own (« Choose a plan »): `{ for: <the text it belongs to>, label, run }`. It is shown only while the notice still says that
          // text, so a newer notice never inherits a button that was meant for an older one.
          const [flashAct, setFlashAct] = React.useState(null)
          React.useEffect(() => {
            if (flash === '') return undefined
            const id = window.setTimeout(() => { setFlash(''); setFlashSwitch(false); setFlashAct(null) }, flashSwitch === true || flashAct !== null ? 12000 : 7000)
            // On a phone the footer card is not drawn (the avatar opens its menu as a sheet, which closes on the choice): the notice would be set in a place nobody sees. It is then said by a toast of the
            // page, which does not depend on the sheet.
            // « Not seen » is read where the notice really is: a box with a size can still sit below the screen (a drawer that is shut), so the point at its centre must be on the screen AND be the notice's own.
            const look = window.setTimeout(() => { try { const el = document.querySelector('[data-kb="foot-flash"]'); const r = el !== null ? el.getBoundingClientRect() : null; const cx = r !== null ? r.left + r.width / 2 : -1; const cy = r !== null ? r.top + r.height / 2 : -1; const on = r !== null && r.width > 0 && r.height > 0 && cx >= 0 && cy >= 0 && cx < window.innerWidth && cy < window.innerHeight && el.contains(document.elementFromPoint(cx, cy)); if (on !== true) pageToast(flash) } catch (e) { /* no toast */ } }, 80)
            return () => { window.clearTimeout(id); window.clearTimeout(look) }
          }, [flash])
          // The account page of the SERVER, in the system browser: signed in through the single-use console link the host asks for.
          const openAccountPage = (section, workspaceId) => {
            askAccountPage(section, workspaceId).then((r) => {
              if (r !== null && r !== undefined && r.ok === true) {
                // A success nobody sees reads as « nothing happens » (the tab opens in another window, or behind): say that it is opening.
                setFlashSwitch(false)
                if (r.opened === true) { setFlash(t('accountOpened')); return }
                const shown = openHandedLink(r.url)
                setFlash(t(shown === true ? 'accountOpened' : 'accountPopupBlocked'))
                return
              }
              // The server turned this device away (revoked, or a server on a new database): « try again in a moment » would never help. Say what happened, and the footer reads it now.
              if (r !== null && r !== undefined && r.status === 'revoked') { setFlashSwitch(false); setFlash(t('sessionEnded')); void load(); return }
              // The server does not answer: say WHICH one, and offer to go to another when there is one.
              const down = serverDownNote(r, t)
              setFlashSwitch(down !== null && down.canSwitch === true)
              setFlash(down !== null ? down.text : (r !== null && r !== undefined && r.error === 'email_not_verified' ? t('accountNeedsVerify') : t('accountOpenFail')))
            }).catch(() => { setFlashSwitch(false); setFlash(t('accountOpenFail')) })
          }
          // The server this DSH talks to, signed out too: « Create an account » opens ITS sign-up page.
          const [serverInfo, setServerInfo] = React.useState(null)
          const [autoStart, setAutoStart] = React.useState(false)
          const [phase, setPhase] = React.useState('loading')
          const [state, setState] = React.useState({})
          // Read again when the account's state changes: a server switch from Settings > Servers signs the page out and in.
          React.useEffect(() => {
            let on = true
            callLocal('/server', 'GET').then((r) => { if (on === true && r !== null && r !== undefined && r.ok === true && r.server !== null && typeof r.server === 'object') setServerInfo(Object.assign({}, r.server, { source: r.source })) }).catch(() => null)
            return () => { on = false }
          }, [phase])
          spacePlanRef.current = state !== null && state !== undefined && state.space_plan !== undefined ? state.space_plan : null
          // A choice of team in progress: `{ id, name }` (and `dsh: true` while a team's DSH starts) from the moment the person chooses until it is through (see pickSpace). Nothing else is chosen meanwhile.
          const [switching, setSwitching] = React.useState(null)
          const switchingRef = React.useRef(null)
          // The server ended this connection (a device revoked from the account page, a new database): the signed-out row then says « Sign in again » and why, not the plain words.
          const [ended, setEnded] = React.useState(false)
          // The connection file of this DSH is there but cannot be read (damaged, half written, wrong rights) and no copy helps: the row says so instead of the first-time words.
          const [unreadable, setUnreadable] = React.useState(false)
          // How the last pairing ended when it was not a success (`denied`, `expired`): said in the row, which stays until the person tries again.
          const [pairNote, setPairNote] = React.useState(null)
          const wasConnectedRef = React.useRef(false)
          const liveRef = React.useRef(true)

          React.useEffect(() => () => { liveRef.current = false }, [])

          const load = React.useCallback(async () => {
            let status = null
            try { status = await callLocal('/status', 'GET') } catch (e) { status = null }
            if (liveRef.current !== true) return
            if (status === null) {
              // Transient network/host failure (l6-robust-03): keep the last known signed-in card instead of flipping to « Sign in / Sign up ».
              if (wasConnectedRef.current === true) return
              setPhase('disconnected')
              return
            }
            if (status.connected === true) {
              wasConnectedRef.current = true
              setEnded(false)
              setUnreadable(false)
              setPairNote(null)
              setState(status.state !== undefined && status.state !== null ? status.state : {})
              setPhase('connected')
              return
            }
            if (status.status === 'pending') { setPairNote(null); setUnreadable(false); setPhase('pairing'); return }
            const gone = status.status === 'revoked'
            const damaged = status.status === 'unreadable'
            setEnded(gone)
            setUnreadable(damaged)
            // The row flipped from the account to « Sign in again » while the person was looking elsewhere: tell them why, once.
            if (gone === true && wasConnectedRef.current === true) { setFlashSwitch(false); setFlash(t('sessionEnded')) }
            if (damaged === true && wasConnectedRef.current === true) { setFlashSwitch(false); setFlash(t('sessionUnreadable')) }
            wasConnectedRef.current = false
            setPhase('disconnected')
          }, [])

          // `open` is in the dependencies: when the sheet closes we
          // re-read the local state, so a pairing that has just finished shows up
          // in the row without reloading the page.
          React.useEffect(() => { void load() }, [load, open])
          React.useEffect(() => {
            const onOnline = () => { void load() }
            try { window.addEventListener('online', onOnline) } catch (e) { /* no window */ }
            return () => { try { window.removeEventListener('online', onOnline) } catch (e) { /* no window */ } }
          }, [load])

          // Choosing a team opens that team's own DSH (docs/dev/team-profiles-cadrage.md): started when it is not running, in a window of its own. The model route of a DSH is never moved
          // from one space to another, so there is nothing to wait for and no chat to open here.
          // Opens the DSH of a team (started when it is not running, a few seconds), or the personal DSH, in a window named after it so that a second choice finds it again. The card says « Starting… » meanwhile.
          // A browser may refuse a window opened this long after the click: the person is told and offers the click that opens it.
          const openOwnDsh = async (id, name, personal) => {
            if (switchingRef.current !== null) return { ok: false, error: 'busy_switching' }
            switchingRef.current = { id: id, name: name }
            setSwitching({ id: id, name: name, dsh: true })
            const end = () => { switchingRef.current = null; if (liveRef.current === true) setSwitching(null) }
            let res = null
            try { res = personal === true ? await callLocal('/team-dsh/personal', 'GET') : await callLocal('/team-dsh/open', 'POST', { workspace_id: id }) } catch (e) { res = null }
            end()
            const address = res !== null && res.ok === true ? (typeof res.signed_url === 'string' && res.signed_url !== '' ? res.signed_url : res.url) : null
            if (typeof address !== 'string' || address === '') {
              setFlashSwitch(false)
              // `dsh_not_found`: this host has no DSH to start a team in (the phone's embedded engine): trying again will not help, so the notice says so instead of « try again ».
              setFlash(res !== null && res.error === 'dsh_not_found' ? t('teamDshPhone') : quotaFill(t('teamDshFailed'), { name: name }))
              return { ok: false, error: res !== null && typeof res.error === 'string' ? res.error : 'failed' }
            }
            const windowName = personal === true ? 'kybernos-personal' : 'kybernos-team-' + id
            let opened = null
            try { opened = window.open(address, windowName) } catch (e) { opened = null }
            if (opened === null || opened === undefined) {
              const text = quotaFill(t('teamDshReady'), { name: name })
              setFlashSwitch(false)
              setFlashAct({ for: text, label: t('teamDshOpen'), run: () => { try { window.open(address, windowName) } catch (e) { /* the person opens it by hand */ } } })
              setFlash(text)
            }
            return { ok: true, opened: true }
          }
          // A team, or Personal asked from a team's DSH, is another DSH (`nameHint`: a team the person has just joined or made is not in this render's list yet: it is a team). Personal asked of the
          // personal DSH is that DSH itself; if an older version left it on a team, the choice puts it back.
          const pickSpace = async (id, nameHint) => {
            if (switchingRef.current !== null || typeof id !== 'string') return { ok: false, error: 'busy_switching' }
            const known = (Array.isArray(state.workspaces) ? state.workspaces : []).filter((w) => w !== null && w.id === id)[0]
            const name = known !== undefined ? espaceVue(known, t).name : (typeof nameHint === 'string' ? nameHint : '')
            if (id === state.active_workspace_id) return { ok: true, same: true }
            const personal = known !== undefined && spaceIsPersonal(known) === true
            const inTeamDsh = typeof state.team_dsh === 'string' && state.team_dsh !== ''
            if (inTeamDsh === true || personal !== true) return openOwnDsh(id, name, personal)
            switchingRef.current = { id: id, name: name }
            setSwitching({ id: id, name: name })
            const end = () => { switchingRef.current = null; if (liveRef.current === true) setSwitching(null) }
            let res = null
            try { res = await callLocal('/space/active', 'POST', { workspace_id: id }) } catch (e) { res = null }
            end()
            if (res === null || res.ok !== true) {
              setFlashSwitch(false)
              setFlash(t('spaceUnknown'))
              return { ok: false, error: res !== null && typeof res.error === 'string' ? res.error : 'failed' }
            }
            refreshThenLoad(HOST_REFRESH_ACTION_GAP_MS)
            return { ok: true }
          }

          // The host reads the SERVER again only every five minutes by itself (index.js `profileRefreshTick`), so a role changed, a person removed, a team joined or left on the web
          // reached DSH up to five minutes late (recette L2-05). The window now asks the host to read it: when it comes back into view and every 30 s while it is visible, and
          // after the team actions it makes itself (create, join, switch by hand). Bounded: never more than one read in flight, never two within HOST_REFRESH_GAP_MS (a focus right
          // after a timer costs nothing: the host also skips a read younger than `max_age_ms`), only while the person is signed in. /status (a local read) follows each one.
          const refreshAtRef = React.useRef(0)
          const refreshingRef = React.useRef(false)
          const refreshHost = React.useCallback(async (gap) => {
            if (refreshingRef.current === true || wasConnectedRef.current !== true) return false
            if (Date.now() - refreshAtRef.current < gap) return false
            refreshingRef.current = true
            refreshAtRef.current = Date.now()
            try { await callLocal('/refresh', 'POST', { max_age_ms: gap }); return true } catch (e) { return false } finally { refreshingRef.current = false }
          }, [])
          const refreshThenLoad = React.useCallback((gap) => {
            void load()
            void refreshHost(gap).then((read) => { if (read === true && liveRef.current === true) return load(); return undefined }).catch(() => null)
          }, [load, refreshHost])
          // The failure row of a team's own DSH whose team the person has left asks, with « Open Personal », for the person's own DSH: the same call as choosing Personal in the menu.
          React.useEffect(() => {
            const toPersonal = () => {
              const mine = (Array.isArray(state.workspaces) ? state.workspaces : []).filter((w) => w !== null && spaceIsPersonal(w) === true)[0]
              void openOwnDsh(mine !== undefined ? mine.id : '', mine !== undefined ? espaceVue(mine, t).name : 'Personal', true)
            }
            window.addEventListener('kybernos-cloud:open-personal', toPersonal)
            return () => window.removeEventListener('kybernos-cloud:open-personal', toPersonal)
          }, [state, t])
          React.useEffect(() => {
            const again = () => { if (document.visibilityState === 'visible') refreshThenLoad(HOST_REFRESH_GAP_MS) }
            // A failed turn that shows the host's teams are out of date (the error row below) asks for the same thing, at once.
            const changed = () => { refreshThenLoad(HOST_REFRESH_ACTION_GAP_MS) }
            const timer = window.setInterval(again, 30000)
            document.addEventListener('visibilitychange', again)
            window.addEventListener('focus', again)
            window.addEventListener('kybernos-cloud:profile-changed', changed)
            return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', again); window.removeEventListener('focus', again); window.removeEventListener('kybernos-cloud:profile-changed', changed) }
          }, [refreshThenLoad])

          // A pairing under way is asked about from here too: it used to end (refused in the browser, expired, or confirmed) and the row said nothing until the card was
          // opened. The host makes one call of simultaneous askers (this and the open card), so the two never fight over the token. A refusal or an expiry is said where the
          // person looks (a notice, and the row's own line, which stays until they try again); a confirmation reads the account.
          React.useEffect(() => {
            if (phase !== 'pairing') return undefined
            let asking = false
            const ask = async () => {
              if (asking === true || document.visibilityState === 'hidden') return
              asking = true
              try {
                const r = await callLocal('/poll', 'POST')
                if (liveRef.current !== true || r === null || r === undefined) return
                if (r.connected === true) { void load(); return }
                if (r.status === 'denied' || r.status === 'expired') {
                  setPairNote(r.status)
                  setFlashSwitch(false)
                  setFlash(t(r.status === 'denied' ? 'pairingDenied' : 'pairingExpired'))
                  void load()
                }
              } catch (e) { /* the next tick asks again */ } finally { asking = false }
            }
            const id = window.setInterval(ask, 3000)
            return () => window.clearInterval(id)
          }, [phase])

          // The meter of the card: how much of the allowance is used in the ACTIVE team (a percentage, never tokens or money), read from the host (it asks the
          // server) when the card appears, when the active team changes, when the window comes back into view, every two minutes, and as soon as the quota notice
          // has read a refusal. A failed read keeps the last figure; changing team clears it, so one team's percent is never shown under another's name.
          const [quota, setQuota] = React.useState(null)
          const quotaSpace = phase === 'connected' && typeof state.active_workspace_id === 'string' ? state.active_workspace_id : null
          React.useEffect(() => {
            setQuota(null)
            if (quotaSpace === null) return undefined
            let on = true
            const read = () => {
              callLocal('/quota', 'GET').then((r) => {
                if (on !== true || r === null || r === undefined) return
                if (r.ok === true) setQuota(quotaStamp(r))
                // The host found the server no longer accepts this device (the read ended the connection): the row says so now, not at the next 30-second read.
                else if (r.status === 'revoked') void load()
              }).catch(() => null)
            }
            read()
            const seen = () => { if (document.visibilityState === 'visible') read() }
            const timer = window.setInterval(read, QUOTA_METER_REFRESH_MS)
            document.addEventListener('visibilitychange', seen)
            window.addEventListener('kybernos-cloud:quota-read', read)
            return () => {
              on = false
              window.clearInterval(timer)
              document.removeEventListener('visibilitychange', seen)
              window.removeEventListener('kybernos-cloud:quota-read', read)
            }
          }, [quotaSpace])

          // The plan catalogue (public) is read as soon as the account is there: the menu then knows whether the plan is the top one when it opens (no « Upgrade » that shows and goes).
          React.useEffect(() => { if (phase === 'connected') void readPlans() }, [phase])

          // The sheet can be opened from another plugin (Models page):
          // same window event as the former button, nothing new.
          React.useEffect(() => {
            const ouvrir = () => setOpen(true)
            window.addEventListener('kybernos-cloud:open', ouvrir)
            return () => window.removeEventListener('kybernos-cloud:open', ouvrir)
          }, [])

          // The phone link (kybernos-mobile) asks for Settings › Servers when its server does not answer: a window event, like the other bundles' requests.
          React.useEffect(() => {
            const ouvrirServeurs = () => { setMenuOpen(false); setNotifOpen(false); openServersPage() }
            window.addEventListener('kybernos-cloud:servers', ouvrirServeurs)
            return () => window.removeEventListener('kybernos-cloud:servers', ouvrirServeurs)
          }, [])

          // Another plugin can open the team switcher (same seam as the account card).
          React.useEffect(() => {
            const ouvrirSelecteur = () => setMenuOpen(true)
            window.addEventListener('kybernos-cloud:switch', ouvrirSelecteur)
            return () => window.removeEventListener('kybernos-cloud:switch', ouvrirSelecteur)
          }, [])

          // The core plugin sends a real click on DSH's own account launcher here (it should not be reachable: its area is hidden, but
          // a shell that renamed its classes would show it): the person lands in OUR menu, connected or not.
          React.useEffect(() => {
            const ouvrirMenu = () => { setNotifOpen(false); setMenuOpen(true) }
            window.addEventListener('kybernos-cloud:menu', ouvrirMenu)
            return () => window.removeEventListener('kybernos-cloud:menu', ouvrirMenu)
          }, [])

          // State published for the OTHER plugins of the footer: the notification
          // bell is hidden as long as there is no account
          // (`data-kb-cloud="off"`). While the read is in progress we publish
          // NOTHING — hiding the bell on a mere network delay would be
          // a lie.
          React.useEffect(() => {
            try {
              const root = document.documentElement
              if (phase === 'loading') root.removeAttribute('data-kb-cloud')
              else root.setAttribute('data-kb-cloud', phase === 'connected' ? 'on' : 'off')
            } catch (e) { /* document unavailable */ }
          }, [phase])

          // What the composer's cues need: the space the card names (the chosen one while a switch waits), its working folder when the host names one, and whether a switch waits.
          React.useEffect(() => {
            if (phase !== 'connected') { cueSet(null, null, false); return }
            const chosen = switching !== null ? (Array.isArray(state.workspaces) ? state.workspaces : []).filter((w) => w !== null && w.id === switching.id)[0] : undefined
            // « Starting… » of a team's own DSH changes nothing about who is billed here: the pill (« Switching… ») is for a switch of the billed team only.
            const starting = switching !== null && switching.dsh === true
            cueSet(chosen !== undefined && starting !== true ? chosen : espaceActifEntry(state), state.space_folder, switching !== null && starting !== true)
          }, [phase, state, switching])

          // The active team has no folder yet (it was joined before folders existed): the host makes it, once per team and page. It opens no chat: only a switch does.
          const folderAsked = React.useRef(new Set())
          React.useEffect(() => {
            if (phase !== 'connected') return
            const id = typeof state.active_workspace_id === 'string' ? state.active_workspace_id : null
            const entry = espaceActifEntry(state)
            if (id === null || entry === undefined || entry === null || spaceIsPersonal(entry) || typeof state.space_folder === 'string' || folderAsked.current.has(id)) return
            folderAsked.current.add(id)
            callLocal('/space/folder', 'POST', { workspace_id: id }).then((r) => { if (r !== null && r !== undefined && r.ok === true) void load() }).catch(() => null)
          }, [phase, state])

          // The first run opens this same page above itself (`window.__KB_SIGNIN__`, read by kybernos-plugin): the address is typed there, and it says what comes next.
          const [guest, setGuest] = React.useState(null) // { email, accepted, onDone, onClose, onBrowser }
          React.useEffect(() => {
            if (inPhoneApp === true) return undefined
            const seam = { v: 1, open: (asked) => { if (asked !== null && typeof asked === 'object') setGuest(asked) } }
            try { window.__KB_SIGNIN__ = seam } catch (e) { return undefined }
            return () => { try { if (window.__KB_SIGNIN__ === seam) delete window.__KB_SIGNIN__ } catch (e) { /* gone */ } }
          }, [])
          const leaveGuest = (then, value) => { setGuest(null); try { if (typeof then === 'function') then(value) } catch (e) { /* the first run is gone */ } }
          const openAndConnect = () => { setPairNote(null); setAutoStart(true); setOpen(true) }
          const openCard = () => { setAutoStart(false); setOpen(true) }
          // « Sign in » from the signed-out menu and from a padlock's sheet: the shell's own door when it lists `signin` (`kybernos://signin`, contract §1c), else the device-code card as ever.
          const signInHere = () => {
            if (shellCan('signin') === true && onAppServer(serverInfo, serverInfo === null ? undefined : serverInfo.source) === true) { try { window.location.assign('kybernos://signin'); return } catch (e) { /* the card below */ } }
            openAndConnect()
          }
          // « Upgrade », « See plans », a screen that needs a paid plan: the person's own plan is bought here; a team's is managed on the website.
          const openOffers = (screen, preset) => {
            // In the phone app the app's own plan screen answers (it knows what this build may sell), the same as the menu's « My plan »; it did nothing, and said nothing (R19-MOB-28).
            if (inPhoneApp === true) {
              if (shellCan('plans') === true) { try { window.location.assign('kybernos://plans'); return } catch (e) { /* the bridge below */ } }
              try { if (window.__KB_APP__.openSettings('plan') === true) return } catch (e) { /* no bridge */ }
              setFlashSwitch(false); setFlash(t('myaPlanWeb')); return
            }
            const entry = phase === 'connected' ? espaceActifEntry(state) : null
            if (planSpaceIsTeam(entry)) { openAccountPage('plan', entry.id); return }
            setPayPreset(preset !== null && typeof preset === 'object' && typeof preset.level === 'string' ? preset.level : null)
            setPayScreen(screen === 'topup' ? 'topup' : 'offers')
          }
          openOffersRef.current = openOffers
          // Choosing an offer while signed out: sign in, and the offers come back (within ten minutes).
          const signInForOffers = () => { setPayScreen(null); wantsOffersRef.current = Date.now(); signInHere() }
          React.useEffect(() => {
            if (phase !== 'connected' || wantsOffersRef.current === 0) return
            const since = wantsOffersRef.current
            wantsOffersRef.current = 0
            if (Date.now() - since < 600000) { setPayPreset(null); setPayScreen('offers') }
          }, [phase])
          // The padlocks of the signed-out phone: the rows the locked preset lists carry a padlock (CSS, by the html attribute below) and a tap opens a sheet instead of the page.
          // Whether « Create an account » stays here (the e-mail page) or goes to the server's web page: asked when the signed-out menu opens.
          const [emailDoor, setEmailDoor] = React.useState(false)
          React.useEffect(() => {
            if (menuOpen !== true || phase !== 'disconnected' || inPhoneApp === true) return undefined
            let on = true
            callLocal('/sign-in-options', 'GET').then((r) => { if (on === true) setEmailDoor(r !== null && r !== undefined && r.ok === true && r.email === true) }).catch(() => null)
            return () => { on = false }
          }, [menuOpen, phase])
          const [padlockTick, setPadlockTick] = React.useState(0)
          const [padlockSheet, setPadlockSheet] = React.useState(null)
          React.useEffect(() => {
            const again = () => setPadlockTick((n) => n + 1)
            try { window.addEventListener('kb-locked-presets-ready', again) } catch (e) { return undefined }
            return () => { try { window.removeEventListener('kb-locked-presets-ready', again) } catch (e) { /* gone */ } }
          }, [])
          React.useEffect(() => {
            const rows = phase === 'disconnected' || phase === 'pairing' ? padlockRows() : []
            const root = document.documentElement
            if (rows.length === 0) { root.removeAttribute('data-kb-padlock'); setPadlockSheet(null); return undefined }
            root.setAttribute('data-kb-padlock', rows.join(' '))
            const tap = (ev) => {
              const row = ev.target !== null && ev.target !== undefined && typeof ev.target.closest === 'function' ? ev.target.closest('[data-kb-row]') : null
              if (row === null) return
              const id = row.getAttribute('data-kb-row')
              if (rows.indexOf(id) < 0) return
              ev.preventDefault()
              ev.stopPropagation()
              setPadlockSheet(id)
            }
            document.addEventListener('click', tap, true)
            return () => { document.removeEventListener('click', tap, true); root.removeAttribute('data-kb-padlock') }
          }, [phase, padlockTick])
          // The failure row of a turn (a team without a plan) asks for the plan page: the footer owns the console link, so it opens it.
          React.useEffect(() => {
            const plan = (ev) => { const id = ev !== null && ev !== undefined && ev.detail !== null && ev.detail !== undefined && typeof ev.detail.workspace_id === 'string' ? ev.detail.workspace_id : undefined; openAccountPage('plan', id) }
            window.addEventListener('kybernos-cloud:plan', plan)
            return () => window.removeEventListener('kybernos-cloud:plan', plan)
          }, [])
          // Another plugin asks for a page of the account (the gift card of the footer's icons: « Open the referral page »): a window event it may cancel. It is CLAIMED (cancelled) only
          // when the account is connected, because only then can the host sign the person in and open the page; a request left alone is the sender's to serve with its own link, which
          // opens the server's sign-in. The page is the one the menu's entry opens (`section`, a short page name: the host checks it again), for the active team.
          const activeSpace = typeof state.active_workspace_id === 'string' ? state.active_workspace_id : undefined
          React.useEffect(() => {
            const account = (ev) => {
              const section = ev !== null && ev !== undefined && ev.detail !== null && ev.detail !== undefined && typeof ev.detail.section === 'string' ? ev.detail.section : ''
              if (phase !== 'connected' || /^[a-z][a-z0-9-]{0,31}$/.test(section) !== true) return
              try { ev.preventDefault() } catch (e) { /* not cancelable: the sender serves it too */ }
              openAccountPage(section, activeSpace)
            }
            window.addEventListener('kybernos-cloud:account', account)
            return () => window.removeEventListener('kybernos-cloud:account', account)
          }, [phase, activeSpace])
          // A team that was just made and can answer (it has a plan) is opened in its own DSH, like a click on it. One without a plan is not opened (below).
          const enterCreated = async (res) => {
            const made = res !== null && res !== undefined && res.created !== null && typeof res.created === 'object' ? res.created : null
            if (made === null || made.activated !== true || typeof made.id !== 'string') return
            await pickSpace(made.id, typeof made.name === 'string' ? made.name : '')
          }
          // A team that was created WITHOUT a plan is not opened (the server would refuse every call): say so, and offer its plan page.
          const announceCreated = (res) => {
            const made = res !== null && res !== undefined && res.created !== null && typeof res.created === 'object' ? res.created : null
            if (made === null || made.activated !== false) return
            const text = quotaFill(t('wsNewNoPlan'), { name: typeof made.name === 'string' ? made.name : '', here: espaceActifVue(state, t).name })
            setFlashSwitch(false)
            setFlashAct({ for: text, label: t('planChoose'), run: () => openAccountPage('plan', made.id) })
            setFlash(text)
          }

          // After an invitation was accepted: the new team is opened in its own DSH, except a team that has no plan: it cannot answer a
          // model call, so the person stays where they are and is told, as for a team they just created.
          const announceJoined = (res) => {
            const j = res !== null && res !== undefined && res.joined !== null && typeof res.joined === 'object' ? res.joined : null
            if (j === null || typeof j.id !== 'string') return
            if (j.plan_key === 'none') {
              const text = quotaFill(t('joinNoPlan'), { name: typeof j.name === 'string' ? j.name : '', here: espaceActifVue(state, t).name })
              setFlashSwitch(false)
              setFlashAct(j.role === 'owner' || j.role === 'admin' ? { for: text, label: t('planChoose'), run: () => openAccountPage('plan', j.id) } : null)
              setFlash(text)
              return
            }
            void pickSpace(j.id, j.name)
          }

          const user = state.user !== undefined && state.user !== null ? state.user : {}
          const device = typeof state.device_label === 'string' && state.device_label.trim() !== '' ? state.device_label.trim() : null

          let corps = null
          if (phase === 'connected') {
            // ── The UNIFIED CARD (30/09 rework, « Open menu » mockup) ──
            // A single card: initials tile, workspace name, « who ·
            // plan », phone and bell. Clicking opens the unified MENU;
            // the former rows (workspace, identity) have been merged into it.
            const actif = typeof state.active_workspace_id === 'string' ? state.active_workspace_id : null
            const vueEspace = espaceActifVue(state, t)
            // While a switch waits on DSH the card already shows the team that was chosen (its tile and colour) with « Switching… » under its name.
            const chosenEntry = switching !== null ? (Array.isArray(state.workspaces) ? state.workspaces : []).filter((w) => w !== null && w.id === switching.id)[0] : undefined
            const shownEntry = chosenEntry !== undefined ? chosenEntry : espaceActifEntry(state)
            const shownView = chosenEntry !== undefined ? espaceVue(chosenEntry, t) : vueEspace
            const nomEspace = shownView.name
            const mfaNote = mfaNoteText(state.space_plan !== undefined && state.space_plan !== null ? state.space_plan.mfa : null, nomEspace, t, fmtDate)
            const planEspace = planNameOf(state, user, t)
            // A personal space draws no gauge here: its allowance is the Kybernos plan's, which a person on a key of their own never touches. The composer's chip
            // (kybernos-usage) says it, only on a Kybernos model. A team keeps its meter: the pool is the team's to manage.
            // The space the card shows decides; the quota's own word only counts when the card has no entry for it (a quota fetched just before a switch still names the old space).
            const personalQuota = shownEntry !== null && typeof shownEntry === 'object'
              ? spaceIsPersonal(shownEntry)
              : (quota !== null && quota !== undefined && quota.workspace !== null && typeof quota.workspace === 'object' && quota.workspace.personal === true)
            const meter = quota !== null && switching === null && personalQuota !== true ? quotaMeterOf(quota, t) : null
            // « Team settings » opens the APP, in the person's browser, signed in (the single-use console link, section `plan`, on the active workspace). It used to
            // open a read-only copy of it in DSH's content zone, and every change in that copy sent the person to the browser anyway (ADR 0054, decision of
            // 2026-10-16): the way in now says where the work happens. The copy is gone from the core bundle too (docs/dev/frame-removal.md).
            const ouvrirAppli = (section) => () => {
              setMenuOpen(false)
              openAccountPage(section, actif)
            }
            // « Account » and « Referral » are pages of DSH's own Settings, drawn by this bundle from the server's facts (2026-11-26: the chat is the person's single
            // entry point); what commits the account opens the web from there. Where Settings cannot show the page, the app's own page opens in the browser instead.
            const ouvrirPageCompte = (id, nom, section) => () => {
              setMenuOpen(false)
              ouvrirReglagesCompte(nom, id, ouvrirAppli(section))
            }
            const shownName = displayName(user)
            const qui = shownName.value !== '' ? shownName.value : (user.email || t('none'))
            const seDeconnecter = async () => {
              setMenuOpen(false)
              try { await callLocal('/disconnect', 'POST', { confirm: true }) } catch (e) { /* already gone */ }
              void load()
            }
            // The phone's account row: the person, then their plan (a team: its name) and how much of the allowance is used. Unlike the card above it, a personal space says its
            // percent too: the phone's menu has no composer chip beside it to say it.
            const phoneMeter = quota !== null && switching === null ? quotaMeterOf(quota, t) : null
            const phoneSub = switching !== null
              ? t(switching.dsh === true ? 'teamDshStarting' : 'spaceSwitching')
              : (personalQuota === true ? planEspace : nomEspace) + (phoneMeter !== null ? ' · ' + t('accountRowUsed').replace('{pct}', String(phoneMeter.percent)) : '') + (mfaNote !== null ? ' · ⚠ ' + mfaNote.short : '')
            corps = h('div', {
              className: 'kbfp-cardwrap ' + (etroit === true ? 'kbfp-tight2' : ''),
              'data-kb': 'workspace-card',
            },
            h('div', { className: 'kbfp-card' },
              h('button', {
                type: 'button', className: 'kbfp-cardmain', ref: cardRef, title: t('wsPageTitle'),
                'aria-label': meter !== null ? t('wsPageTitle') + ' — ' + meter.title : t('wsPageTitle'), 'aria-haspopup': 'menu',
                'aria-expanded': menuOpen === true ? 'true' : 'false',
                disabled: switching !== null, 'aria-busy': switching !== null ? 'true' : undefined,
                onClick: () => { setNotifOpen(false); setMenuOpen(menuOpen !== true) },
              },
              h('span', { className: 'kbfp-tile', 'aria-hidden': 'true', 'data-update': majDispo === true ? 'true' : undefined, 'data-kb-hue': spaceHue(shownEntry) !== null ? spaceHue(shownEntry) : undefined }, shownView.initials),
              h('span', { className: 'kbfp-cardtxt' },
                // V1-05: the name is ellipsised by CSS; without a title a long name is unreadable everywhere it appears.
                h('span', { className: 'kbfp-cardname', title: nomEspace }, nomEspace),
                switching !== null
                  ? h('span', { className: 'kbfp-cardsub', 'data-kb': 'workspace-card-switching' }, t(switching.dsh === true ? 'teamDshStarting' : 'spaceSwitching'))
                  : h('span', { className: 'kbfp-cardsub', title: mfaNote !== null ? mfaNote.long : undefined, 'data-kb': mfaNote !== null ? 'workspace-card-mfa' : undefined }, (trialOfSpace(state) !== null ? '' : qui + ' · ') + planEspace + ' · ' + (spaceIsPersonal(shownEntry) ? t('spacePrivate') : t('spaceShared')) + (mfaNote !== null ? ' · ⚠ ' + mfaNote.short : '')),
                meter !== null
                  ? h('span', { className: 'kbfp-use', 'data-kb': 'workspace-card-usage', 'data-level': meter.level, 'data-percent': String(meter.percent), title: meter.title },
                    h('span', { className: 'kbfp-usebar', 'aria-hidden': 'true' }, h('span', { className: 'kbfp-usefill', style: { width: meter.percent + '%' } })),
                    h('span', { className: 'kbfp-usepct' }, meter.percent + '%'))
                  : null),
              h('span', { className: 'kbfp-phone', 'data-kb': 'account-row' },
                h('span', { className: 'kbfp-phoneav', 'data-kb': 'account-avatar', 'aria-hidden': 'true', 'data-update': majDispo === true ? 'true' : undefined }, (Array.from(String(qui).trim())[0] || '').toLocaleUpperCase()),
                h('span', { className: 'kbfp-phonetxt', 'data-kb': 'account-text' },
                  h('span', { 'data-kb': 'account-name' }, qui),
                  h('span', { 'data-kb': 'account-sub' }, phoneSub))),
              h('span', { className: 'kbfp-chev', 'data-kb': 'account-chev', 'aria-hidden': 'true' }, h(SwapIcon, { size: 14 }))),
              SHOW_BELL === true || notes.length > 0
                ? h('span', { className: 'kbfp-bellwrap' },
                h('button', {
                  type: 'button', className: 'kbfp-ico', 'data-kb': 'bell',
                  title: t('notifTitle') + (notes.some((n) => n.read !== true) ? ' (' + notes.filter((n) => n.read !== true).length + ')' : ''), 'aria-label': t('notifTitle'),
                  'aria-expanded': notifOpen === true ? 'true' : 'false',
                  onClick: () => {
                    const next = notifOpen !== true
                    setNotifOpen(next)
                    if (next) { try { window.__KB_NOTIFY__.markRead() } catch (e) { /* no store */ } }
                  },
                }, h(BellIcon, { size: 19 }), notes.some((n) => n.read !== true) ? h('i', { className: 'kbfp-belldot', 'data-kb': 'bell-dot', 'aria-hidden': 'true' }) : null),
                notifOpen === true
                  ? h('div', { className: 'kbf-pop kbfp-bellpop', role: 'dialog', 'aria-label': t('notifTitle') },
                      h('div', { className: 'kbf-poptitle kbfp-belltitle' }, t('notifTitle'),
                        notes.length > 0 ? h('button', { type: 'button', className: 'kbfp-noteclear', onClick: () => { try { window.__KB_NOTIFY__.clear() } catch (e) { /* no store */ } } }, t('notifClear')) : null),
                      notes.length === 0
                        ? h('div', { className: 'kbc-note' }, t('notifEmpty'))
                        : h('ul', { className: 'kbfp-notes', 'data-kb': 'notif-list' }, notes.map((n) => h('li', { key: n.id, className: 'kbfp-note', 'data-kind': n.kind },
                          h('div', { className: 'kbfp-note-t' }, n.title),
                          n.body !== '' ? h('div', { className: 'kbfp-note-b' }, n.body) : null,
                          h('div', { className: 'kbfp-note-r' },
                            n.action !== null && n.action !== undefined
                              ? h('button', { type: 'button', className: 'kbfp-note-act', onClick: () => { try { window.__KB_NOTIFY__.run(n); window.__KB_NOTIFY__.dismiss(n.id) } catch (e) { /* no store */ } setNotifOpen(false) } }, n.action.label)
                              : null,
                            h('button', { type: 'button', className: 'kbfp-note-x', 'aria-label': t('notifDismiss'), onClick: () => { try { window.__KB_NOTIFY__.dismiss(n.id) } catch (e) { /* no store */ } } }, '×'))))))
                  : null)
                : null,
              menuOpen === true
                ? h(UserMenu, {
                  state: state,
                  quota: quota,
                  busy: switching !== null,
                  onPick: (id) => { void pickSpace(id) },
                  toggleRef: cardRef,
                  narrow: etroit === true,
                  onClose: () => setMenuOpen(false),
                  onChanged: () => { void load() },
                  onCreateSpace: () => {
                    setMenuOpen(false)
                    setNewOpen(true)
                  },
                  onJoinSpace: () => {
                    setMenuOpen(false)
                    setJoinOpen(true)
                  },
                  onAccount: ouvrirPageCompte('kybernos-my-account', t('myaNav'), 'overview'),
                  onReferral: ouvrirPageCompte('kybernos-referral', t('rfpNav'), 'referral'),
                  onAssets: (() => {
                    try {
                      const srv = state !== null && typeof state === 'object' ? (state.server || state.serverUrl || state.webUrl || '') : ''
                      if (typeof srv !== 'string' || srv.trim() === '') return undefined
                      const href = srv.trim().replace(/\/+$/, '') + '/account#phone'
                      return () => { try { setMenuOpen(false); openTab(href) } catch (e) { /* safe fallback */ } }
                    } catch (e) { return undefined }
                  })(),
                  onUsage: () => { setMenuOpen(false); ouvrirReglagesCompte('Usage', 'kybernos-usage') },
                  onUpgrade: () => { setMenuOpen(false); openOffers('offers') },
                  onSpace: ouvrirAppli('plan'),
                  onUpgradePage: ouvrirAppli('plan'),
                  // Not in the phone app: it sells through its own screens (the stores' rules).
                  onSubscription: inPhoneApp ? undefined : () => { setMenuOpen(false); setSubOpen(true) },
                  onLogout: () => { void seDeconnecter() },
                })
                : null))
          } else {
            // Signed out, or a pairing waiting for its confirmation: ONE button, in the place and at the size of the profile row, with
            // the same chevron. It opens OUR menu (sign in = the device-code card, create an account, appearance, DSH's Settings,
            // links) — never DSH's account popover, whose « Sign in » is not our flow.
            const pairing = phase === 'pairing'
            corps = h('div', { className: 'kbf-off' },
              ligneMaj,
              h('div', { className: 'kbfp-cardwrap ' + (etroit === true ? 'kbfp-tight2' : ''), 'data-kb': 'signin-card', ref: offRowRef },
                h('div', { className: 'kbfp-card' },
                  h('button', {
                    type: 'button', className: 'kbfp-cardmain', ref: gearRef, 'data-kb': 'foot-signin',
                    title: pairing ? t('footPairing') : (pairNote !== null ? t(pairNote === 'denied' ? 'pairingDenied' : 'pairingExpired') : (ended === true ? t('sessionEnded') : (unreadable === true ? t('sessionUnreadable') : t('footHint')))), 'aria-label': pairing ? t('pairingTitle') : (ended === true || unreadable === true ? t('footSignInAgain') : t(inPhoneApp ? 'footConnect' : 'footSignInUp')),
                    'aria-haspopup': 'menu', 'aria-expanded': menuOpen === true ? 'true' : 'false',
                    onClick: () => setMenuOpen(menuOpen !== true),
                  },
                  h('span', { className: 'kbfp-tile', 'aria-hidden': 'true' }, h(UserIcon, { size: 18 })),
                  h('span', { className: 'kbfp-cardtxt' },
                    h('span', { className: 'kbfp-cardname' }, pairing ? t('pairingTitle') : (ended === true || unreadable === true ? t('footSignInAgain') : t(inPhoneApp ? 'footConnect' : 'footSignInUp'))),
                    h('span', { className: 'kbfp-cardsub', 'data-kb': pairNote !== null && pairing !== true ? 'foot-pair-note' : (ended === true && pairing !== true ? 'foot-ended' : (unreadable === true && pairing !== true ? 'foot-unreadable' : undefined)) },
                      pairing ? t('footPairingAction') : (pairNote !== null ? t(pairNote === 'denied' ? 'footPairDenied' : 'footPairExpired') : (ended === true ? t('footEnded') : (unreadable === true ? t('footUnreadable') : (phase === 'loading' ? t('loading') : t('footSyncSub'))))))),
                  h('span', { className: 'kbfp-chev', 'aria-hidden': 'true' }, h(SwapIcon, { size: 14 }))))),
              menuOpen === true
                ? h(OffMenu, {
                  pairing: pairing,
                  ended: ended === true || unreadable === true,
                  anchorRef: offRowRef,
                  toggleRef: gearRef,
                  signupUrl: (serverInfo !== null && typeof serverInfo.web === 'string' && serverInfo.web !== '' ? serverInfo.web : (serverInfo !== null && typeof serverInfo.api === 'string' ? serverInfo.api : '')),
                  onClose: () => setMenuOpen(false),
                  onConnect: pairing ? openCard : signInHere,
                  onSignup: emailDoor === true && pairing !== true ? openCard : undefined,
                  onPlans: () => { setMenuOpen(false); openOffers('offers') },
                })
                : null)
          }

          return h('div', { className: 'kbf-root', ref: racineRef },
            flash !== ''
              ? h('div', { className: 'kbfp-flash', role: 'status', 'data-kb': 'foot-flash' }, h('span', { className: 'kbfp-flashtext' }, flash),
                flashSwitch === true ? h('button', { type: 'button', className: 'kbfp-flashact', 'data-kb': 'foot-switch-server', onClick: () => { setFlash(''); setFlashSwitch(false); openServersPage() } }, t('srvSwitch')) : null,
                flashAct !== null && flashAct.for === flash ? h('button', { type: 'button', className: 'kbfp-flashact', 'data-kb': 'foot-flash-action', onClick: () => { const run = flashAct.run; setFlash(''); setFlashAct(null); run() } }, flashAct.label) : null)
              : null,
            corps,
            subOpen !== false && phase === 'connected'
              // The person's own subscription: what it opens is bought for them, whatever the active space is. 'stop': opened on the stop question.
              ? h(SubscriptionPage, { stop: subOpen === 'stop', onClose: () => setSubOpen(false), onPlans: (screen) => { setSubOpen(false); setPayPreset(null); setPayScreen(screen) } })
              : null,
            // Not in the phone app: it sells through its own screens (the stores' rules).
            payScreen !== null && inPhoneApp !== true
              ? h(PayPage, {
                key: payScreen + (phase === 'connected' ? ':in' : ':out'), screen: payScreen, preset: payPreset, signedIn: phase === 'connected', onClose: () => setPayScreen(null), onSignIn: signInForOffers,
                onMine: () => { setPayScreen(null); setSubOpen(true) },
                onWeb: () => openOnWeb('plan', (Array.isArray(state.workspaces) ? state.workspaces.filter(spaceIsPersonal)[0] || {} : {}).id),
              })
              : null,
            newOpen === true
              ? h(NewSpacePanel, {
                onClose: () => setNewOpen(false),
                onCreated: (res) => { void load(); refreshThenLoad(HOST_REFRESH_ACTION_GAP_MS); announceCreated(res); void enterCreated(res) },
              })
              : null,
            joinOpen === true
              ? h(JoinPanel, {
                onClose: () => setJoinOpen(false),
                web: typeof state.web_url === 'string' ? state.web_url : '',
                email: typeof user.email === 'string' ? user.email : '',
                onJoined: (res) => { void load(); refreshThenLoad(HOST_REFRESH_ACTION_GAP_MS); announceJoined(res) },
              })
              : null,
            padlockSheet !== null
              ? h(PadlockSheet, { row: padlockSheet, onClose: () => setPadlockSheet(null), onSignIn: () => { setPadlockSheet(null); signInHere() } })
              : null,
            open === true
              ? h(CloudCard, {
                onClose: () => { setOpen(false); setAutoStart(false) },
                autoStart: autoStart,
                signedOut: phase === 'disconnected',
                onConnection: () => { void load() },
              })
              : null,
            guest !== null
              ? h(SignInScreen, {
                over: true,
                email: guest.email,
                accepted: guest.accepted === true,
                onClose: () => leaveGuest(guest.onClose),
                onDone: (res) => {
                  try { window.dispatchEvent(new Event('kybernos-cloud:profile-changed')) } catch (e) { /* Event absent */ }
                  void load()
                  leaveGuest(guest.onDone, res)
                },
                onBrowser: () => leaveGuest(guest.onBrowser),
              })
              : null)
        }

        ctx.effect(() => styles.insert(CLOUD_CSS), 'kybernos-cloud: styles')
        ctx.effect(() => slots.inject('sidebar.footer.action', () => slots.register(
          { name: 'sidebar.footer.action', id: 'kybernos-cloud', order: 21 }, CloudFoot)),
        'kybernos-cloud: profile row in the sidebar footer')
        // ── Where the work of a chat runs: one of the person's cloud computers ───────────────────────────────
        // The same choice as the « This machine ▾ » menu of the E2B plugin (kybernos-computers), for a DSH where that plugin is off: the choice is kept by this host
        // (`/kybernos-cloud/computer/target`), which tells the agent where to do the work and gives it the cloud_computer_task tool (computer-turn.mjs). Where the E2B menu is on, it
        // carries the cloud rows itself and says so with `window.__KB_ENV_SELECTOR__`: this one draws nothing then, so there are never two buttons.
        // Handing work to a cloud computer is a beta for paid plans (owner, 2026-12-08): the host says whether the account's plan opens it (`paid` of the target read); anything but
        // true shows the rows greyed with « Available with a subscription ». The host refuses the choice and the tool refuses the task too: this is only what the person sees.
        const RUNON_SUB = { awake: 'runOnAwake', asleep: 'runOnAsleep', winding_down: 'runOnWinding', waking: 'runOnWaking', off: 'runOnOff' }
        const RUNON_MODES = ['local', 'hybrid', 'cloud']
        const runOnCall = async (path, method, payload) => {
          try {
            const res = await fetch(path, {
              method, credentials: 'same-origin', cache: 'no-store', headers: { 'content-type': 'application/json' },
              body: method === 'POST' ? JSON.stringify(payload) : undefined,
            })
            return await res.json().catch(() => null)
          } catch (e) { return null }
        }
        /** The host's answer, read the same way for the read and for the write: `mode` is top-level, `target` is the existing `{ computer_id, name }`; a mode that needs a machine
         *  falls back to local when the host holds none, so the menu never shows hybrid/cloud without a named machine. */
        const runOnStateOf = (res) => {
          const target = res !== null && typeof res === 'object' && res.target !== null && typeof res.target === 'object'
            ? { id: String(res.target.computer_id), name: String(res.target.name || '') }
            : null
          const mode = res !== null && typeof res === 'object' && RUNON_MODES.indexOf(res.mode) > 0 && target !== null ? res.mode : 'local'
          return { target, mode }
        }
        /** The native composer shell of this chat: the conversation service first, then the session's own scope (the root service is not always injected here). */
        const runOnShell = (sessionId) => {
          if (typeof sessionId !== 'string' || sessionId === '') return null
          try {
            const conv = ctx !== null && ctx !== undefined && typeof ctx.get === 'function' ? ctx.get('conversation') : null
            if (conv !== null && conv !== undefined && conv.input !== null && conv.input !== undefined && typeof conv.input.shell === 'function') {
              const shell = conv.input.shell(sessionId)
              if (shell !== null && shell !== undefined) return shell
            }
          } catch (e) { /* no binding */ }
          try {
            const sessions = ctx !== null && ctx !== undefined && typeof ctx.get === 'function' ? ctx.get('sessions') : null
            const scope = sessions !== null && sessions !== undefined && typeof sessions.scope === 'function' ? sessions.scope(sessionId) : null
            const conv = scope !== null && scope !== undefined && typeof scope.get === 'function' ? scope.get('conversation') : null
            if (conv !== null && conv !== undefined && conv.input !== null && conv.input !== undefined && typeof conv.input.shell === 'function') {
              const shell = conv.input.shell(sessionId)
              if (shell !== null && shell !== undefined) return shell
            }
          } catch (e) { /* scope unavailable */ }
          return null
        }
        const tellRunOn = () => { try { window.dispatchEvent(new CustomEvent('kybernos-run-on')) } catch (e) { /* nobody listens */ } }
        /** « Prepare a goal »: prefixes `/goal ` to THIS chat's draft through the native `shell.actions.setDraft` and never submits. Returns false when the composer or the
         *  draft cannot be touched: a leading slash command other than `/goal` is already there, a send or adjudication is in flight, or the shell is unavailable. An existing
         *  `/goal` is left as it is (true, idempotent). Draft references and quotes keep their spans (offsets shifted by the prefix), and the separate attachment ids are not
         *  touched by `setDraft`, so attachments stay attached. Shared as `window.__KB_PREPARE_GOAL__(sessionId)` for the alternate picker and the phone. */
        const prepareGoal = (sessionId) => {
          try {
            const shell = runOnShell(sessionId)
            if (shell === null || shell.actions === null || shell.actions === undefined || typeof shell.actions.setDraft !== 'function') return false
            const state = shell.snapshot !== null && shell.snapshot !== undefined && typeof shell.snapshot === 'object' ? shell.snapshot : {}
            const snap = shell.draftSnapshot !== null && shell.draftSnapshot !== undefined && typeof shell.draftSnapshot === 'object' ? shell.draftSnapshot : null
            const draft = typeof state.draft === 'string' ? state.draft : (snap !== null && typeof snap.text === 'string' ? snap.text : '')
            const trimmed = draft.replace(/^\s+/, '')
            const claimName = state.claim !== null && state.claim !== undefined && typeof state.claim.name === 'string' ? state.claim.name.toLowerCase() : ''
            const typedName = trimmed.charAt(0) === '/' ? (trimmed.slice(1).match(/^[A-Za-z0-9_-]+/) || [''])[0].toLowerCase() : ''
            const command = claimName !== '' ? claimName : typedName
            if (command === 'goal') return true
            if (command !== '' || (state.claim !== null && state.claim !== undefined)) return false
            if (typeof state.phase === 'string' && state.phase !== 'plain') return false
            const prefix = '/goal '
            const baseText = snap !== null && typeof snap.text === 'string' ? snap.text : draft
            const refs = snap !== null && Array.isArray(snap.references) ? snap.references : []
            const quotes = snap !== null && Array.isArray(snap.quotes) ? snap.quotes : []
            if (refs.length > 0 || quotes.length > 0) {
              // A plain string would drop chips and quotes: shift their spans after the new leading command and hand them back as a full snapshot.
              shell.actions.setDraft({
                text: prefix + baseText,
                references: refs.map((r) => Object.assign({}, r, { offset: r.offset + prefix.length })),
                quotes: quotes.map((q) => Object.assign({}, q, { offset: q.offset + prefix.length })),
              })
            } else {
              shell.actions.setDraft(prefix + baseText)
            }
            return true
          } catch (e) { return false }
        }
        // The composer's panel (the model seat) carries this choice too: « Works on », beside the model of Kaby and of its subtasks. While it is there (`window.__KB_SEAT_PLACE__`) this
        // component keeps doing the reading, the guards and the writes, and lends them through `window.__KB_RUN_ON__`; its button is not drawn, and a click on it (the phone's « + » sheet
        // presses it) opens the panel at that place.
        const runOnShared = new Map()
        const runOnLent = {
          get: (sessionId) => runOnShared.get(sessionId) || null,
          save: (sessionId, next) => { const at = runOnShared.get(sessionId); return at === undefined ? Promise.resolve(t('runOnErrSession')) : at.save(next) },
          prepareGoal: (sessionId) => prepareGoal(sessionId),
          t: (key) => t(key),
        }
        const RunOn = (props) => {
          const sessionId = props !== null && typeof props === 'object' && typeof props.sessionId === 'string' ? props.sessionId : ''
          const [open, setOpen] = React.useState(false)
          const [list, setList] = React.useState(null)
          const [target, setTarget] = React.useState(null)
          const [mode, setMode] = React.useState('local')
          // The environments of the chat's workspace (names and computers) and the one this chat works in, '' for none.
          const [envs, setEnvs] = React.useState({ title: '', list: [] })
          const [env, setEnv] = React.useState('')
          const [paid, setPaid] = React.useState(null)
          const [loaded, setLoaded] = React.useState(false)
          const [error, setError] = React.useState(null)
          const [busy, setBusy] = React.useState(false)
          const [details, setDetails] = React.useState(false)
          const [taskModel, setTaskModel] = React.useState('')
          const bump = React.useState(0)[1]
          const boxRef = React.useRef(null)
          // Every write takes a new sequence number; an async read started before it (or while a write is in flight) is dropped, so polling can never undo a choice being saved.
          const writeSeq = React.useRef(0)
          const writingRef = React.useRef(false)
          const applyState = (res) => {
            const next = runOnStateOf(res)
            setTarget(next.target)
            setMode(next.mode)
            setEnv(res !== null && typeof res === 'object' && typeof res.environment === 'string' && next.target !== null ? res.environment : '')
            if (res !== null && typeof res.paid === 'boolean') setPaid(res.paid)
          }
          React.useEffect(() => {
            let alive = true
            const probe = async () => {
              if (window.__KB_ENV_SELECTOR__ === true || sessionId === '') return
              const seq = writeSeq.current
              try { if (typeof document !== 'undefined' && document.hidden === true) return } catch (e) { /* no document */ }
              const k = await runOnCall('/kybernos-cloud/computers', 'GET')
              if (alive !== true || writeSeq.current !== seq || writingRef.current === true) return
              setList(k !== null && k.ok === true && k.connected === true && Array.isArray(k.computers) ? k.computers.filter((c) => c !== null && typeof c === 'object' && typeof c.id === 'string').map((c) => ({ id: c.id, name: String(c.name || ''), state: String(c.state || 'off') })) : null)
              const g = await runOnCall('/kybernos-cloud/computer/target?session=' + encodeURIComponent(sessionId), 'GET')
              if (alive === true && writeSeq.current === seq && writingRef.current !== true && g !== null && g.ok === true) {
                applyState(g)
                setPaid(g.paid === true ? true : (g.paid === false ? false : null))
                setEnvs({ title: String(g.workspace || ''), list: (Array.isArray(g.environments) ? g.environments : []).filter((e) => e !== null && typeof e === 'object' && typeof e.id === 'string' && e.computer !== null && typeof e.computer === 'object') })
                setTaskModel(typeof g.task_model === 'string' ? g.task_model : '')
                setLoaded(true)
              }
            }
            void probe()
            const timer = setInterval(() => { void probe() }, 30000)
            const again = () => { bump((n) => n + 1); void probe() }
            window.addEventListener('kybernos-env-selector', again)
            return () => { alive = false; clearInterval(timer); window.removeEventListener('kybernos-env-selector', again); if (runOnShared.delete(sessionId) === true) tellRunOn() }
          }, [sessionId])
          // A computer that is gone from the list (deleted, or another account signed in), or a plan that no longer opens the beta, is no longer the choice: the host forgets it,
          // so the agent is not told to use it. The chat falls back to this Mac and never picks another machine in its place.
          React.useEffect(() => {
            if (list === null || target === null || (paid !== false && list.some((c) => c.id === target.id) === true)) return
            if (writingRef.current === true) return
            writeSeq.current += 1
            writingRef.current = true
            setTarget(null)
            setMode('local')
            setEnv('')
            void runOnCall('/kybernos-cloud/computer/target/set', 'POST', { computer_id: null, name: '', sessionId, mode: 'local' })
              .then((set) => { if (set !== null && set.ok === true) applyState(set) })
              .finally(() => { writingRef.current = false })
          }, [list, target, paid, sessionId])
          // What the panel reads. Nothing is lent while another menu holds the choice, or before the host answered: the panel then has no « Works on ».
          const lent = window.__KB_ENV_SELECTOR__ !== true && sessionId !== '' && loaded === true
          React.useEffect(() => {
            if (lent !== true) { if (runOnShared.delete(sessionId) === true) tellRunOn(); return }
            const rows = (Array.isArray(list) ? list : []).map((c) => {
              const key = RUNON_SUB[c.state] !== undefined ? c.state : 'off'
              return { id: c.id, name: c.name === '' ? 'Cloud Computer' : c.name, sub: t(paid === true ? RUNON_SUB[key] : 'runOnPaidOnly'), usable: paid === true && key !== 'off' && key !== 'waking' }
            })
            // An environment is one more place, named `env:<id>`, that is as usable as its computer. One whose computer is gone is not offered.
            const places = envs.list.flatMap((e) => { const on = rows.find((r) => r.id === e.computer.id); return on === undefined ? [] : [{ id: 'env:' + e.id, name: String(e.name || ''), sub: on.name + ' · ' + on.sub, usable: on.usable, env: true }] })
            const at = env !== '' ? places.find((p) => p.id === 'env:' + env) : undefined
            runOnShared.set(sessionId, { paid, mode, target: at === undefined ? target : { id: at.id, name: at.name }, taskModel, workspace: envs.title, save: (next) => saveRef.current(next), machines: places.concat(rows) })
            tellRunOn()
          }, [lent, list, target, mode, paid, taskModel, envs, env, sessionId])
          const saveRef = React.useRef(null)
          React.useEffect(() => {
            if (open !== true) return
            // The welcome composer sits halfway up the screen, unlike an active chat.
            const menu = boxRef.current?.querySelector?.('.kbro-menu')
            const place = () => {
              if (!menu || !boxRef.current) return
              const anchor = boxRef.current.getBoundingClientRect()
              const x = Math.max(12, Math.min(anchor.left, window.innerWidth - menu.offsetWidth - 12))
              const y = Math.max(12, anchor.top - menu.offsetHeight - 6)
              menu.style.left = (x - anchor.left) + 'px'
              menu.style.right = 'auto'
              menu.style.bottom = (anchor.bottom - y - menu.offsetHeight) + 'px'
            }
            place()
            const observer = menu && typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
            if (observer) { observer.observe(menu); observer.observe(boxRef.current) }
            window.addEventListener('resize', place)
            const away = (e) => { if (boxRef.current !== null && boxRef.current.contains(e.target) !== true) setOpen(false) }
            const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
            document.addEventListener('mousedown', away)
            document.addEventListener('keydown', esc)
            return () => { observer?.disconnect(); window.removeEventListener('resize', place); document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
          }, [open])
          // Fail closed: no chat id, the E2B menu already offering the selector, or a host that has not answered yet draws nothing. Once the host answered the target read, the
          // menu opens even with zero cloud computers or a disconnected computers list (`list` stays null when unknown, the machines are then none), so Local and the goal action
          // (independent from the cloud) can always be reached.
          if (window.__KB_ENV_SELECTOR__ === true || sessionId === '' || loaded !== true) return null
          const locked = paid !== true
          const machines = Array.isArray(list) ? list : []
          const usable = (c) => {
            const key = RUNON_SUB[c.state] !== undefined ? c.state : 'off'
            return locked !== true && key !== 'off' && key !== 'waking'
          }
          const chosenRow = target !== null ? machines.find((c) => c.id === target.id) : undefined
          const firstUsable = machines.find((c) => usable(c) === true)
          const targetUsable = chosenRow !== undefined && usable(chosenRow) === true
          const hasUsable = targetUsable || firstUsable !== undefined
          const canCloud = locked !== true && hasUsable
          const selectId = chosenRow !== undefined ? chosenRow.id : (firstUsable !== undefined ? firstUsable.id : '')
          const nameOf = (row) => row.name === '' ? 'Cloud Computer' : row.name
          const targetName = target !== null ? (target.name !== '' ? target.name : (chosenRow !== undefined ? nameOf(chosenRow) : 'Cloud Computer')) : (firstUsable !== undefined ? nameOf(firstUsable) : 'Cloud Computer')
          const d = mode === 'local' ? '' : targetName
          const sayError = (set) => {
            const err = set !== null && typeof set === 'object' && typeof set.error === 'string' ? set.error : ''
            if (err === 'abonnement_requis') setPaid(false)
            const text = t({ abonnement_requis: 'runOnPaidOnly', session_requise: 'runOnErrSession', ordinateur_invalide: 'runOnErrChoice', mode_invalide: 'runOnErrChoice' }[err] || 'runOnErrGeneric')
            setError(text)
            return text
          }
          const save = async (next) => {
            if (sessionId === '' || writingRef.current === true) return t('runOnErrGeneric')
            writeSeq.current += 1
            writingRef.current = true
            setBusy(true)
            setError(null)
            try {
              const set = await runOnCall('/kybernos-cloud/computer/target/set', 'POST', next)
              if (set !== null && set.ok === true) { applyState(set); setError(null); return '' }
              return sayError(set)
            } finally { writingRef.current = false; setBusy(false) }
          }
          saveRef.current = (next) => {
            const place = typeof next.id === 'string' && next.id.indexOf('env:') === 0 ? envs.list.find((e) => 'env:' + e.id === next.id) : undefined
            return save(place === undefined ? { computer_id: next.id, name: next.name, sessionId, mode: next.mode } : { computer_id: place.computer.id, name: String(place.computer.name || ''), environment: place.id, sessionId, mode: next.mode })
          }
          const pickMode = (nextMode) => {
            if (busy === true || nextMode === mode) return
            if (nextMode === 'local') { void save({ computer_id: null, name: '', sessionId, mode: 'local' }); return }
            if (canCloud !== true) return
            let row
            if (target !== null) {
              row = targetUsable ? chosenRow : undefined
              if (row === undefined) { setError(t('runOnErrChoice')); return }
            } else row = firstUsable
            if (row === undefined) return
            void save({ computer_id: row.id, name: row.name, sessionId, mode: nextMode })
          }
          const pickMachine = (id) => {
            if (busy === true || id === selectId) return
            const row = machines.find((c) => c.id === id)
            if (row === undefined || usable(row) !== true) return
            void save({ computer_id: id, name: row.name, sessionId, mode })
          }
          const modeLabel = { local: t('runOnModeLocal'), hybrid: t('runOnModeHybrid'), cloud: t('runOnModeCloud') }
          const plain = mode === 'local' ? t('runOnLocalPlain') : mode === 'hybrid' ? t('runOnHybridPlain') : t('runOnCloudPlain')
          const example = mode === 'local' ? t('runOnLocalExample') : mode === 'hybrid' ? t('runOnHybridExample') : t('runOnCloudExample')
          const fill = (s) => s.replace(/\{d\}/g, d)
          const devText = mode === 'local'
            ? 'orchestrator=local\nworkers=local'
            : mode === 'hybrid'
              ? 'orchestrator=local\nworkers=cloud:' + d + '\n' + t('runOnMacYes')
              : 'orchestrator=cloud:' + d + '\nworkers=cloud:' + d + '\n' + t('runOnMacNo')
          const modes = [
            { id: 'local', name: t('runOnModeLocal'), sub: t('runOnModeLocalSub'), disabled: busy === true, locked: false },
            { id: 'hybrid', name: t('runOnModeHybrid'), sub: t('runOnModeHybridSub'), disabled: busy === true || canCloud !== true, locked: canCloud !== true },
            { id: 'cloud', name: t('runOnModeCloud'), sub: t('runOnModeCloudSub'), disabled: busy === true || canCloud !== true, locked: canCloud !== true },
          ]
          const label = mode === 'local' ? modeLabel[mode] : modeLabel[mode] + ' · ' + targetName
          const inSeat = window.__KB_SEAT_PLACE__ === true
          return h('div', { ref: boxRef, className: 'kbro-root' + (inSeat ? ' in-seat' : ''), 'data-kb': 'run-on-selector' },
            h('button', {
              type: 'button', className: 'kbro-btn', 'data-kb': 'run-on-button', 'data-on': mode !== 'local' ? 'true' : 'false',
              'data-mode': mode, 'data-kb-goal-session': sessionId,
              title: t('runOnTitle'), 'aria-label': t('runOnTitle'), 'aria-haspopup': 'menu', 'aria-expanded': open === true ? 'true' : 'false',
              onClick: () => { if (inSeat) document.dispatchEvent(new CustomEvent('kbmsl:open-place', { detail: { sessionId } })); else setOpen(open !== true) },
            },
              h('span', { className: 'kbro-dot' }),
              label,
              ' ▾'),
            open === true && !inSeat
              ? h('div', { className: 'kbro-menu', role: 'dialog', 'aria-label': t('runOnTitle'), 'data-kb': 'run-on-menu' },
                  h('h4', { className: 'kbro-head' }, t('runOnWhere')),
                  modes.map((opt) => h('label', {
                    key: opt.id, className: 'kbro-op', 'data-kb': 'run-on-mode-' + opt.id, 'data-on': opt.id === mode ? 'true' : 'false',
                    'data-locked': opt.locked === true ? 'true' : 'false',
                    title: opt.locked === true ? t('runOnPaidOnly') : undefined,
                  },
                    h('input', {
                      type: 'radio', name: 'kbro-mode', value: opt.id, checked: opt.id === mode, disabled: opt.disabled === true,
                      onChange: () => { pickMode(opt.id) },
                    }),
                    h('span', null,
                      h('span', { className: 'kbro-name' }, opt.name),
                      h('span', { className: 'kbro-sub' }, opt.locked === true && locked === true ? t('runOnPaidOnly') : opt.sub)))),
                  h('div', { className: 'kbro-ex', 'data-kb': 'run-on-explain' },
                    h('b', null, t('runOnPlain')), ' ', fill(plain),
                    h('br'), h('br'),
                    h('b', null, t('runOnExample')), ' ', fill(example)),
                  h('div', { className: 'kbro-row', 'data-kb': 'run-on-machine-row', hidden: mode === 'local' },
                    h('span', null, t('runOnMachine')),
                    machines.length === 0
                      ? h('span', { className: 'kbro-sub', 'data-kb': 'run-on-no-machine' }, t('runOnNoMachine'))
                      : h('select', {
                        className: 'kbro-sel', 'data-kb': 'run-on-machine', 'aria-label': t('runOnMachine'), value: selectId, disabled: busy === true,
                        onChange: (e) => { pickMachine(e.target.value) },
                      },
                        machines.map((c) => {
                          const key = RUNON_SUB[c.state] !== undefined ? c.state : 'off'
                          const off = usable(c) !== true
                          return h('option', { key: c.id, value: c.id, disabled: off },
                            nameOf(c) + (off ? ' · ' + (locked === true ? t('runOnPaidOnly') : (key === 'off' || key === 'waking' ? t(RUNON_SUB[key]) : t('runOnPaidOnly'))) : ''))
                        }))),
                  h('hr', { className: 'kbro-sep' }),
                  h('label', { className: 'kbro-row', 'data-kb': 'run-on-details-row' },
                    h('span', null, t('runOnDetails')),
                    h('input', {
                      type: 'checkbox', className: 'kbro-sw', role: 'switch', 'data-kb': 'run-on-details', 'aria-label': t('runOnDetails'),
                      checked: details === true, onChange: (e) => setDetails(e.target.checked === true),
                    })),
                  details === true ? h('code', { className: 'kbro-code', 'data-kb': 'run-on-dev' }, devText) : null,
                  h('hr', { className: 'kbro-sep' }),
                  h('h4', { className: 'kbro-head' }, t('runOnAutoTitle')),
                  h('button', {
                    type: 'button', className: 'kbro-goal', 'data-kb': 'run-on-prepare-goal',
                    onClick: () => {
                      if (prepareGoal(sessionId) === true) { setError(null); setOpen(false) } else setError(t('runOnGoalBlocked'))
                    },
                  }, t('runOnGoal')),
                  h('div', { className: 'kbro-ex', 'data-kb': 'run-on-goal-hint' }, t('runOnGoalHint')),
                  error !== null ? h('div', { className: 'kbro-error', role: 'alert', 'data-kb': 'run-on-error' }, error) : null)
              : null)
        }
        try {
          ctx.effect(() => slots.inject('conversation.input.left', () => slots.register(
            { name: 'conversation.input.left', id: 'kybernos-cloud-run-on', order: 61 }, (props) => {
              try {
                const sid = props !== null && typeof props === 'object' && typeof props.sessionId === 'string' ? props.sessionId : ''
                return h(RunOn, Object.assign({}, props, { key: 'kybernos-run-on:' + sid }))
              } catch (e) { return null }
            })), 'kybernos-cloud: where the work runs (cloud computer)')
        } catch (e) { /* the composer stays as DSH draws it */ }
        // The goal action is shared with the alternate picker (remote computers) and the phone: same native composer write, same guards, cleaned up with the plugin.
        try {
          ctx.effect(() => {
            try { Object.defineProperty(window, '__KB_PREPARE_GOAL__', { configurable: true, writable: true, value: prepareGoal }) } catch (e) { /* no window */ }
            return () => { try { if (window.__KB_PREPARE_GOAL__ === prepareGoal) delete window.__KB_PREPARE_GOAL__ } catch (e) { /* gone */ } }
          }, 'kybernos-cloud: prepare a goal for the alternate picker and the phone')
          ctx.effect(() => {
            window.__KB_RUN_ON__ = runOnLent
            tellRunOn()
            return () => { if (window.__KB_RUN_ON__ === runOnLent) delete window.__KB_RUN_ON__; tellRunOn() }
          }, 'kybernos-cloud: where the work runs, lent to the composer\'s panel')
        } catch (e) { /* optional */ }
        // The cues of a team space: the pills (a list slot each in the composer's dock and the new chat's options row, beside the other pills), the placeholder, and the accessor the
        // core plugin reads for the new chat's heading. A failure here leaves the composer as DSH draws it.
        try {
          for (const slotName of ['conversation.composer.dock', 'conversation.hero.options']) {
            ctx.effect(() => slots.inject(slotName, () => slots.register(
              { name: slotName, id: 'kybernos-cloud-cues', order: 3 }, () => { try { return h(CuePills, null) } catch (e) { return null } })), 'kybernos-cloud: cues of a team space in ' + slotName)
          }
          ctx.effect(() => mountPlaceholderSweep(), 'kybernos-cloud: placeholder of a team space')
          ctx.effect(() => {
            try { Object.defineProperty(window, '__KB_SPACE_CUE__', { configurable: true, get: cueNow }) } catch (e) { /* no window */ }
            return () => { try { delete window.__KB_SPACE_CUE__ } catch (e) { /* gone */ } }
          }, 'kybernos-cloud: space cue for the core plugin')
        } catch (e) { /* the cues are optional */ }

        // ── The card of a connected app in a chat set to « never ask » (journey UJ-203, connector-ask.mjs) ───────────────────────────────
        // The host holds the call and says what waits for THIS chat; this asks it every second and draws the engine's own approval card (the factory `conversation.approval.card`, handed to
        // every slot as `renderFactorySlot`) in the composer dock: the same card as for a command, with the person's tap sent to the host. If the factory is not there, a plain card of
        // the same words: a question that cannot be seen would hold the call until it times out.
        const KbConnectorAsk = (props) => {
          const sessionId = props !== null && props !== undefined && typeof props.sessionId === 'string' ? props.sessionId : ''
          const [asks, setAsks] = React.useState([])
          React.useEffect(() => {
            let alive = true
            const look = async () => {
              try { if (typeof document !== 'undefined' && document.hidden === true) return } catch (e) { /* no document */ }
              const res = await runOnCall('/kybernos-cloud/connector-asks?session=' + encodeURIComponent(sessionId), 'GET')
              if (alive && res !== null && Array.isArray(res.asks)) setAsks((prev) => (JSON.stringify(prev) === JSON.stringify(res.asks) ? prev : res.asks))
            }
            look()
            const timer = setInterval(look, 1000)
            return () => { alive = false; clearInterval(timer) }
          }, [sessionId])
          const first = asks[0]
          if (first === undefined || first === null || first.text === null || typeof first.text !== 'object') return null
          const text = lang() === 'fr' ? first.text.fr : first.text.en
          const title = asks.length > 1 ? text + ' (1/' + asks.length + ')' : text
          const answer = (verdict) => { runOnCall('/kybernos-cloud/connector-asks/answer', 'POST', { id: first.id, answer: verdict }).then(() => setAsks((prev) => prev.filter((x) => x.id !== first.id))) }
          // A turn question (the web guard) has a third button the engine's card cannot draw: draw our own card for it.
          const turnAsk = first.turn === true
          if (!turnAsk && props !== null && props !== undefined && typeof props.renderFactorySlot === 'function') {
            return h('div', { 'data-kb': 'connector-ask', style: { flex: '1 1 100%', minWidth: 0, boxSizing: 'border-box' } },
              props.renderFactorySlot('conversation.approval.card', { requestKey: 'kb-connector-' + first.id, title, canAnswer: () => true, onAllow: () => answer('allow'), onReject: () => answer('reject') }))
          }
          const btn = { height: 32, padding: '0 14px', borderRadius: 16, border: '1px solid var(--dsw-alias-border-l2, #444)', background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer' }
          return h('div', { 'data-kb': 'connector-ask', role: 'alertdialog', 'aria-label': title, style: { flex: '1 1 100%', boxSizing: 'border-box', margin: '8px auto', maxWidth: 'var(--dsh-chat-content-width, 720px)', padding: 12, border: '1px solid var(--dsw-alias-state-warn-primary)', borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 10 } },
            h('div', { style: { fontSize: 13, color: 'var(--dsw-alias-state-warn-primary)' } }, t('connectorAskWaiting')),
            h('div', null, title),
            h('div', { style: { display: 'flex', gap: 8, justifyContent: 'flex-end' } },
              h('button', { type: 'button', style: btn, 'data-kb': 'connector-ask-reject', onClick: () => answer('reject') }, t('connectorAskReject')),
              turnAsk ? h('button', { type: 'button', style: btn, 'data-kb': 'connector-ask-allow-turn', onClick: () => answer('allow_turn') }, t('connectorAskAllowTurn')) : null,
              h('button', { type: 'button', style: { ...btn, background: 'var(--dsw-alias-label-primary, #fff)', color: 'var(--dsw-alias-label-primary-inverted, #000)' }, 'data-kb': 'connector-ask-allow', onClick: () => answer('allow') }, t('connectorAskAllow'))))
        }
        try {
          ctx.effect(() => slots.inject('conversation.composer.dock', () => slots.register(
            { name: 'conversation.composer.dock', id: 'kybernos-cloud-connector-ask', order: 1 }, (props) => { try { return h(KbConnectorAsk, props) } catch (e) { return null } })), 'kybernos-cloud: the card of a connected app in Full access')
        } catch (e) { /* the chat stays as DSH draws it */ }

        // ── The quota notice ──────────────────────────────────────────────────────
        // DSH's own notice says « Request quota exhausted » for every refusal; this one (claimed through the `shell.quota-notice` chain, QUOTA only) asks the host
        // for the facts of the ACTIVE space and says what stopped the person, when it comes back and how to get more. If no fact explains it (the failing provider
        // is another one, the server did not answer) it shows DSH's own message, so nothing is lost.
        const KbQuotaNotice = (props) => {
          const infoPair = React.useState(null)
          const info = infoPair[0]
          const setInfo = infoPair[1]
          React.useEffect(() => {
            let on = true
            callLocal('/quota', 'GET').then((r) => {
              if (on === true) setInfo({ r: quotaStamp(r) })
              // A refused call changed the allowance: the card's meter reads it again now instead of at its next turn.
              try { window.dispatchEvent(new Event('kybernos-cloud:quota-read')) } catch (e) { /* no window events here */ }
            }).catch(() => { if (on === true) setInfo({ r: null }) })
            return () => { on = false }
          }, [])
          React.useEffect(() => {
            const id = window.setTimeout(() => { try { props.dismiss() } catch (e) { /* already gone */ } }, 15000)
            return () => window.clearTimeout(id)
          }, [])
          // A device the server no longer knows: DSH's « Request quota exhausted » is not the reason, the ended session is (the footer says the same and offers the sign-in).
          const ended = info !== null && info.r !== null && info.r !== undefined && info.r.status === 'revoked'
          const verdict = info !== null && ended !== true ? quotaNoticeText(info.r, t) : null
          const text = ended ? t('sessionEnded') : (verdict !== null ? verdict.text : String(props.message || ''))
          const openConsole = () => {
            const wsId = info !== null && info.r !== null && info.r.workspace !== undefined ? info.r.workspace.id : undefined
            // The HOST opens the system browser with the single-use link (the server refuses one that a page-opened tab brings); a host that could not hands the address back.
            callLocal('/console/link', 'POST', Object.assign({ open: true }, typeof wsId === 'string' ? { workspace_id: wsId } : {}, verdict !== null && typeof verdict.section === 'string' ? { section: verdict.section } : {})).then((r) => {
              if (r !== null && r !== undefined && r.ok === true && r.opened !== true && typeof r.url === 'string') { try { window.open(r.url, '_blank', 'noopener,noreferrer') } catch (e) { /* cannot open */ } }
            }).catch(() => null)
            try { props.dismiss() } catch (e) { /* already gone */ }
          }
          return h('div', { className: 'kbqn', role: 'alert', 'data-kb': 'quota-notice' },
            h('span', { className: 'kbqn-text' }, text),
            verdict !== null && verdict.action === true ? h('button', { type: 'button', className: 'kbqn-act', 'data-kb': 'quota-notice-open', onClick: openConsole }, t(typeof verdict.label === 'string' ? verdict.label : 'quotaOpenConsole')) : null,
            h('button', { type: 'button', className: 'kbqn-x', 'aria-label': t('quotaClose'), onClick: () => { try { props.dismiss() } catch (e) { /* already gone */ } } }, '×'))
        }
        ctx.effect(() => slots.inject('shell.quota-notice', () => slots.register(
          { name: 'shell.quota-notice', select: (owner) => (owner !== null && owner !== undefined && owner.code === 'QUOTA' ? owner : null), inject: () => ({}) }, KbQuotaNotice)),
        'kybernos-cloud: notice de quota')

        // ── What is left of the budget, above the message box (mock-up screens 8, 14 and 23 to 24; words in <budget-words>) ─────────────────────────────────────
        // Only when there is something to say: the person's own space is the active one, the chat's model is one of Kybernos's (an own API key is not paid from these budgets), and
        // not in the phone app, which sells through its own screens. The budgets are read again every minute while the page is seen, and at once after a refused call or a payment.
        const BUDGET_LATER = 'kybernos-cloud.budgetLater'
        const KbBudgetAlert = (props) => {
          const mine = props.provider === 'kybernos'
          const [view, setView] = React.useState(null)
          const [later, setLater] = React.useState(() => { try { return localStorage.getItem(BUDGET_LATER) } catch (e) { return null } })
          React.useEffect(() => {
            if (mine !== true) return undefined
            let on = true
            const look = (fresh) => { if (fresh !== true && document.visibilityState === 'hidden') return; readBudgetAlert(fresh).then((v) => { if (on) setView(v) }, () => null) }
            const refused = () => look(true)
            const changed = () => { budgetExtras.sub = null; look(true) }
            const back = () => look(false)
            look(false)
            const timer = window.setInterval(back, 60000)
            window.addEventListener('kybernos-cloud:quota-read', refused)
            window.addEventListener('kybernos-cloud:profile-changed', changed)
            window.addEventListener('focus', back)
            return () => { on = false; window.clearInterval(timer); window.removeEventListener('kybernos-cloud:quota-read', refused); window.removeEventListener('kybernos-cloud:profile-changed', changed); window.removeEventListener('focus', back) }
          }, [mine])
          const alert = mine && view !== null ? budgetAlert(view, Date.now(), later) : null
          if (alert === null) return null
          const run = (action) => {
            if (action.id === 'later') { try { localStorage.setItem(BUDGET_LATER, action.dismiss) } catch (e) { /* no storage: gone until the page is read again */ } setLater(action.dismiss); return }
            try {
              const door = window.__KB_UPGRADE__
              if (action.id === 'key') door.settings()
              else if (action.id === 'topup') door.open('topup')
              else door.open('offers', typeof action.level === 'string' ? { level: action.level } : undefined)
            } catch (e) { /* the account row is not mounted: nothing to open */ }
          }
          return h('div', { className: 'kbba', role: 'region', 'aria-label': t('bgAlert'), 'data-kb': 'budget-alert', 'data-kind': alert.kind, 'data-tone': alert.tone },
            h('p', { className: 'kbba-title' }, kbSay(alert.title)),
            h('p', { className: 'kbba-text' }, kbSay(alert.text), alert.rest !== undefined && alert.rest !== null ? ' ' + kbSay(alert.rest) : ''),
            h('div', { className: 'kbba-acts' }, alert.actions.map((a) => h('button', { key: a.id + (a.level || ''), type: 'button', className: 'kbba-btn', 'data-tone': a.tone, 'data-kb': 'budget-' + a.id, onClick: () => run(a) }, kbSay(a.label)))),
            alert.link === null || alert.link === undefined ? null : h('button', { type: 'button', className: 'kbba-link', 'data-kb': 'budget-' + alert.link.id, onClick: () => run(alert.link) }, kbSay(alert.link.label)))
        }
        try {
          ctx.inject(['slots', 'modelDirectories', 'remote.session'], (scope) => {
            const models = scope.modelDirectories
            if (inPhoneApp === true || models === null || models === undefined || typeof models.directoryFor !== 'function') return
            // The provider of this chat's model, as the engine's directory says it and as it changes.
            const KbBudgetSlot = (props) => {
              const sessionId = props !== null && props !== undefined && typeof props.sessionId === 'string' ? props.sessionId : ''
              const [provider, setProvider] = React.useState(null)
              React.useEffect(() => {
                let off = null
                try {
                  const directory = models.directoryFor(sessionId)
                  const read = () => { try { const c = directory.store.getSnapshot().current; setProvider(c !== null && typeof c === 'object' ? c.provider : null) } catch (e) { setProvider(null) } }
                  read()
                  off = directory.store.subscribe(read)
                  if (directory.store.getSnapshot().current === null || directory.store.getSnapshot().current === undefined) Promise.resolve(directory.load()).catch(() => null)
                } catch (e) { setProvider(null) }
                return () => { try { if (typeof off === 'function') off() } catch (e) { /* the directory is gone */ } }
              }, [sessionId])
              return h(KbBudgetAlert, { provider })
            }
            scope.effect(() => scope.slots.inject('conversation.input.dock', () => scope.slots.register(
              { name: 'conversation.input.dock', id: 'kybernos-cloud-budget', order: 18 }, (props) => { try { return h(KbBudgetSlot, props) } catch (e) { return null } })), 'kybernos-cloud: what is left of the budget, above the message box')
          })
        } catch (e) { /* an engine without a model directory: no alert */ }

        // ── The « To approve » page and its menu row (approvals-thread.mjs) ─────────────────────────────────────────────────────────────────────
        try {
          const callApprovals = (method, path, body) => fetch('/kybernos-cloud' + path, { method, cache: 'no-store', credentials: 'same-origin', ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
            .then((r) => r.json()).then((j) => (j !== null && typeof j === 'object' ? j : { ok: false })).catch(() => ({ ok: false, error: 'unreachable' }))
          const approvals = makeApprovals({ lang, call: callApprovals })
          ctx.effect(() => styles.insert(APPROVALS_CSS), 'kybernos-cloud: style of the approvals page')
          ctx.effect(() => slots.inject('main.kybernos-business', () => slots.register({ name: 'main.kybernos-business', key: APPROVALS_ID }, approvals.Page)), 'kybernos-cloud: approvals page')
          ctx.effect(() => {
            let off = null
            let timer = null
            let tries = 0
            // the core publishes its registry when IT is applied, which may be after this bundle
            const declare = () => {
              timer = null
              try { if (window.__KB_MENU__ && typeof window.__KB_MENU__.register === 'function') { off = window.__KB_MENU__.register({ id: APPROVALS_ID, group: 'business', icon: 'shield', label: { en: 'To approve', fr: 'À valider' }, order: 5 }); return } } catch (e) { return }
              tries += 1
              if (tries < 100) timer = setTimeout(declare, 100)
            }
            declare()
            const stop = approvals.watch()
            return () => { if (timer !== null) clearTimeout(timer); stop(); try { if (typeof off === 'function') off() } catch (e) { /* already taken back */ } }
          }, 'kybernos-cloud: approvals menu row')
        } catch (e) { /* the cards above the message box still ask */ }

        // ── What Kaby asked to send, waiting for the person's « Allow » (`conversation.input.dock`) ───────────────────────────────────────────────
        // The server keeps every e-mail, reply and call a device asked for until the person answers (ADR 0071 § 5.4). This card shows each one word for word, read again
        // every 10 s and when the window comes back, and carries the answer; « Allow » is what sends. Nothing here decides: the server checks and sends.
        try {
          ctx.inject(['slots'], (scope) => {
            if (inPhoneApp === true) return
            const KbOutboundAsk = () => {
              const [items, setItems] = React.useState([])
              const [said, setSaid] = React.useState({})
              const [busy, setBusy] = React.useState('')
              const read = React.useCallback(() => fetch('/kybernos-cloud/outbound-approvals', { cache: 'no-store', credentials: 'same-origin' })
                .then((r) => r.json()).then((j) => { if (j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.approvals)) setItems(j.approvals) }).catch(() => null), [])
              React.useEffect(() => {
                read()
                const timer = window.setInterval(read, 10000)
                window.addEventListener('focus', read)
                return () => { window.clearInterval(timer); window.removeEventListener('focus', read) }
              }, [read])
              // « Allow » carries back the one-time value the host handed this card for the request (recette UC-08): only what drew the card can send.
              const answer = (id, decision, nonce) => {
                setBusy(id)
                fetch('/kybernos-cloud/outbound-approvals/decide', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(decision === 'allowed' ? { id, decision, nonce } : { id, decision }) })
                  .then((r) => r.json()).catch(() => ({ ok: false, error: 'unreachable' }))
                  .then((j) => {
                    const text = j !== null && typeof j === 'object' && j.ok === true ? (decision === 'allowed' ? t('oaSent') : t('oaDenied')) : (j && j.error === 'late' ? t('oaLate') : j && j.error === 'premium_number_blocked' ? t('oaBlocked') : t('oaFailed').split('{code}').join(String(j && j.error ? j.error : 'refused')))
                    setSaid((prev) => Object.assign({}, prev, { [id]: text }))
                    setBusy('')
                    window.setTimeout(() => { setSaid((prev) => { const next = Object.assign({}, prev); delete next[id]; return next }); read() }, 4000)
                  })
              }
              if (items.length === 0) return null
              const row = (label, value) => value === null || value === undefined || value === '' ? null : h('p', { className: 'kbba-text' }, h('strong', null, label), ' ', value)
              return h('div', { role: 'region', 'aria-label': t('oaRegion'), 'data-kb': 'outbound-ask' }, items.map((a) => h('div', { key: a.id, className: 'kbba', 'data-kind': 'outbound', 'data-tone': 'info' },
                h('p', { className: 'kbba-title' }, a.kind === 'spokesperson' ? t('oaSpokes') : a.kind === 'voice_capture' ? t('oaVoice') : a.kind === 'call' ? t('oaCall') : a.kind === 'reply' ? t('oaReply') : t('oaEmail')),
                row(t('oaFrom'), a.from),
                a.kind === 'spokesperson' ? null : row(t('oaTo'), a.to),
                a.kind === 'spokesperson' ? row(t('oaGreeting'), a.subject) : a.kind === 'call' ? row(t('oaDigits'), a.subject) : a.kind === 'voice_capture' ? null : row(t('oaSubject'), a.subject),
                (a.kind === 'email' || a.kind === 'reply') && Array.isArray(a.attachments) && a.attachments.length > 0
                  ? h('p', { className: 'kbba-text', 'data-kb': 'outbound-files' }, h('strong', null, t('oaFiles')), ' ', a.attachments.map((f) => f.name + (typeof f.size === 'number' ? ' (' + (f.size < 1048576 ? Math.max(1, Math.round(f.size / 1024)) + ' KB' : (f.size / 1048576).toFixed(1) + ' MB') + ')' : '')).join(', '))
                  : null,
                a.kind === 'voice_capture' ? h('p', { className: 'kbba-text', 'data-kb': 'outbound-voice' }, t('oaVoiceNote')) : a.kind === 'spokesperson' ? row(t('oaBrief'), a.text) : a.kind === 'call' ? row(t('oaPurpose'), a.text) : h('p', { className: 'kbba-text', 'data-kb': 'outbound-text' }, a.text),
                a.kind === 'call' || a.kind === 'voice_capture' ? row(t('oaPrice'), a.priceText) : null,
                said[a.id] !== undefined
                  ? h('p', { className: 'kbba-text', role: 'status' }, said[a.id])
                  : h('div', { className: 'kbba-acts' },
                    h('button', { type: 'button', className: 'kbba-btn', 'data-tone': 'main', 'data-kb': 'outbound-allow', disabled: busy !== '', onClick: (ev) => { if (ev && ev.nativeEvent && ev.nativeEvent.isTrusted === false) return; answer(a.id, 'allowed', a.nonce) } }, t('oaAllow')),
                    h('button', { type: 'button', className: 'kbba-btn', 'data-kb': 'outbound-deny', disabled: busy !== '', onClick: () => answer(a.id, 'denied') }, t('oaDeny'))))))
            }
            scope.effect(() => scope.slots.inject('conversation.input.dock', () => scope.slots.register(
              { name: 'conversation.input.dock', id: 'kybernos-cloud-outbound-ask', order: 17 }, () => { try { return h(KbOutboundAsk) } catch (e) { return null } })), 'kybernos-cloud: what Kaby asked to send, above the message box')
          })
        } catch (e) { /* no slots: no card */ }

        // ── What the chosen cloud computer asks before an action that leaves it (`conversation.input.dock`) ──────────────────────────────────────────
        // A mission handed over with `cloud_computer_task` runs its own commands and files with no question; an e-mail, a payment, a connected app asks the person first
        // (the « mixed » rule, 2026-12-08). The server keeps the question (`GET /v1/me/approvals`); this card shows the chosen computer's ones, read every 10 s and when
        // the window comes back, and carries the answer. Nothing chosen, nothing asked: the host answers an empty list without calling the server.
        try {
          ctx.inject(['slots'], (scope) => {
            if (inPhoneApp === true) return
            const KbComputerAsk = (props) => {
              const sessionId = props !== null && typeof props === 'object' && typeof props.sessionId === 'string' ? props.sessionId : ''
              const [items, setItems] = React.useState([])
              const [said, setSaid] = React.useState({})
              const [busy, setBusy] = React.useState('')
              const read = React.useCallback(() => fetch('/kybernos-cloud/computer/approvals?session=' + encodeURIComponent(sessionId), { cache: 'no-store', credentials: 'same-origin' })
                .then((r) => r.json()).then((j) => { if (j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.approvals)) setItems(j.approvals) }).catch(() => null), [sessionId])
              React.useEffect(() => {
                read()
                const timer = window.setInterval(read, 10000)
                window.addEventListener('focus', read)
                return () => { window.clearInterval(timer); window.removeEventListener('focus', read) }
              }, [read])
              const answer = (id, decision) => {
                setBusy(id)
                fetch('/kybernos-cloud/computer/approvals/decide', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, decision }) })
                  .then((r) => r.json()).catch(() => ({ ok: false, error: 'unreachable' }))
                  .then((j) => {
                    const text = j !== null && typeof j === 'object' && j.ok === true ? (decision === 'denied' ? t('caDenied') : t('caAllowed')) : (j && j.error === 'late' ? t('caLate') : t('caFailed').split('{code}').join(String(j && j.error ? j.error : 'refused')))
                    setSaid((prev) => Object.assign({}, prev, { [id]: text }))
                    setBusy('')
                    window.setTimeout(() => { setSaid((prev) => { const next = Object.assign({}, prev); delete next[id]; return next }); read() }, 4000)
                  })
              }
              if (items.length === 0) return null
              const KIND = { shell: 'caShell', write: 'caWrite', edit: 'caEdit', connector: 'caConnector' }
              return h('div', { role: 'region', 'aria-label': t('caRegion'), 'data-kb': 'computer-ask' }, items.map((a) => h('div', { key: a.id, className: 'kbba', 'data-kind': 'computer', 'data-tone': 'warn' },
                h('p', { className: 'kbba-title' }, t('caTitle')),
                h('p', { className: 'kbba-text' }, h('strong', null, t(KIND[a.kind] || 'caOther'))),
                a.summary === '' ? null : h('p', { className: 'kbba-text', 'data-kb': 'computer-ask-text' }, h('strong', null, t('caWhat')), ' ', a.summary),
                said[a.id] !== undefined
                  ? h('p', { className: 'kbba-text', role: 'status' }, said[a.id])
                  : h('div', { className: 'kbba-acts' },
                    h('button', { type: 'button', className: 'kbba-btn', 'data-tone': 'main', 'data-kb': 'computer-ask-allow', disabled: busy !== '', onClick: () => answer(a.id, 'allowed') }, t('caAllow')),
                    h('button', { type: 'button', className: 'kbba-btn', 'data-kb': 'computer-ask-allow-turn', disabled: busy !== '', onClick: () => answer(a.id, 'allowed_turn') }, t('caAllowTurn')),
                    h('button', { type: 'button', className: 'kbba-btn', 'data-kb': 'computer-ask-deny', disabled: busy !== '', onClick: () => answer(a.id, 'denied') }, t('caDeny'))))))
            }
            scope.effect(() => scope.slots.inject('conversation.input.dock', () => scope.slots.register(
              { name: 'conversation.input.dock', id: 'kybernos-cloud-computer-ask', order: 16 }, (props) => { try { return h(KbComputerAsk, props) } catch (e) { return null } })), 'kybernos-cloud: what the cloud computer asks, above the message box')
          })
        } catch (e) { /* no slots: no card */ }

        // ── The « Tâches dans le cloud » card (`conversation.input.dock`, step 3, 2026-12-08) ──────────────────────────────────────────────────────
        // Each mission handed to the cloud computer runs in a thread of its own, so several run at once. This card lists them while one runs or ended in the last hour:
        // one line folded, and opened, each task's state, its last steps, its answer, the files that came back and « Arrêter ». Read every 10 s while open, every 30 s folded,
        // and when the window comes back. A task that ends is said in the card and, when the browser already allows it (never asked from here), in a system banner.
        try {
          ctx.inject(['slots'], (scope) => {
            if (inPhoneApp === true) return
            const KbCloudTasks = () => {
              const [items, setItems] = React.useState([])
              const [open, setOpen] = React.useState(false)
              const [said, setSaid] = React.useState({})
              const [busy, setBusy] = React.useState('')
              const seen = React.useRef(null)
              const read = React.useCallback(() => fetch('/kybernos-cloud/tasks', { cache: 'no-store', credentials: 'same-origin' })
                .then((r) => r.json()).then((j) => {
                  if (j === null || typeof j !== 'object' || j.ok !== true || !Array.isArray(j.tasks)) return
                  const before = seen.current
                  const next = {}
                  for (const x of j.tasks) next[x.id] = x.state
                  if (before !== null) {
                    for (const x of j.tasks) {
                      const was = before[x.id]
                      if (was !== undefined && (was === 'waiting' || was === 'running') && (x.state === 'done' || x.state === 'failed')) {
                        try { if (typeof Notification === 'function' && Notification.permission === 'granted') new Notification(t('ctEndedTitle'), { body: x.title, tag: 'kybernos-cloud-task:' + x.id }) } catch (e) { /* no banner */ }
                      }
                    }
                  }
                  seen.current = next
                  setItems(j.tasks)
                }).catch(() => null), [])
              React.useEffect(() => {
                read()
                const timer = window.setInterval(read, open ? 10000 : 30000)
                window.addEventListener('focus', read)
                return () => { window.clearInterval(timer); window.removeEventListener('focus', read) }
              }, [read, open])
              const stop = (id) => {
                setBusy(id)
                fetch('/kybernos-cloud/tasks/stop', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) })
                  .then((r) => r.json()).catch(() => ({ ok: false, error: 'unreachable' }))
                  .then((j) => {
                    setBusy('')
                    // The server took the stop: the row says it at once, the next read brings the rest.
                    if (j !== null && typeof j === 'object' && j.ok === true && typeof j.state === 'string') setItems((prev) => prev.map((x) => x.id === id ? Object.assign({}, x, { state: j.state }) : x))
                    if (!(j !== null && typeof j === 'object' && j.ok === true)) setSaid((prev) => Object.assign({}, prev, { [id]: t('ctStopFailed').split('{code}').join(String(j && j.error ? j.error : 'refused')) }))
                    read()
                  })
              }
              const dismiss = () => {
                setBusy('dismiss')
                fetch('/kybernos-cloud/tasks/dismiss', { method: 'POST', credentials: 'same-origin' })
                  .then((r) => r.json()).catch(() => ({ ok: false }))
                  .then((j) => {
                    setBusy('')
                    // The server dropped the finished ones: take them off the card at once, the next read brings what is left.
                    if (j !== null && typeof j === 'object' && j.ok === true) setItems((prev) => prev.filter((x) => x.state === 'waiting' || x.state === 'running' || x.state === 'stopping'))
                    read()
                  })
              }
              if (items.length === 0) return null
              const LABEL = { waiting: 'ctWaiting', running: 'ctRunning', stopping: 'ctStopping', done: 'ctDone', failed: 'ctFailed', stopped: 'ctStopped' }
              // A step in words: the tool is a closed code (kyby-steps.mjs), the label a name. A step with no tool (kept by an older version) is its label.
              const STEP = { role_usage: 'ctRoleUsed', bash: 'ctStepRun', shell: 'ctStepRun', write: 'ctStepWrite', edit: 'ctStepWrite', multi_edit: 'ctStepWrite', apply_patch: 'ctStepWrite', notebook_edit: 'ctStepWrite', read: 'ctStepRead', read_image: 'ctStepRead', skill: 'ctStepSkill', subagent: 'ctStepAgent', subagent_fork: 'ctStepAgent', team_task_create: 'ctStepAgent', create_image: 'ctStepImage', create_video: 'ctStepVideo', create_audio: 'ctStepAudio', web_search: 'ctStepSearch', web_fetch: 'ctStepPage', connections_execute: 'ctStepApp', site_publish: 'ctStepPublish' }
              const stepText = (st) => {
                if (st === null || typeof st !== 'object') return typeof st === 'string' ? st : ''
                const label = typeof st.label === 'string' ? st.label : ''
                if (typeof st.tool !== 'string' || st.tool === '') return label
                const key = STEP[st.tool] || 'ctStepOther'
                const x = key === 'ctStepOther' ? (label !== '' ? st.tool + ' · ' + label : st.tool) : label
                return t(key).split('{x}').join(x).replace(/\s*:\s*$/u, '').trim()
              }
              const minutes = (a, b) => Math.max(0, Math.round(((b === null ? Date.now() : Date.parse(b)) - Date.parse(a)) / 60000))
              const live = items.filter((x) => x.state === 'waiting' || x.state === 'running' || x.state === 'stopping').length
              const summary = t('ctSummary').split('{n}').join(String(live)).split('{d}').join(String(items.length - live))
              return h('div', { role: 'region', 'aria-label': t('ctRegion'), 'data-kb': 'cloud-tasks', className: 'kbba', 'data-kind': 'cloud-tasks', 'data-tone': 'info' },
                h('div', { className: 'kbctask-head' },
                  h('p', { className: 'kbba-title kbctask-name', 'data-kb': 'cloud-tasks-summary' }, summary),
                  items.length - live > 0 ? h('button', { type: 'button', className: 'kbba-link', 'data-kb': 'cloud-tasks-dismiss', disabled: busy === 'dismiss', onClick: dismiss }, t('ctDismiss')) : null,
                  h('button', { type: 'button', className: 'kbba-link', 'aria-expanded': open ? 'true' : 'false', 'data-kb': 'cloud-tasks-toggle', onClick: () => setOpen(!open) }, open ? t('ctClose') : t('ctOpen'))),
                open ? items.map((x) => h('div', { key: x.id, className: 'kbctask-row', 'data-kb': 'cloud-task', 'data-state': x.state },
                  h('div', { className: 'kbctask-head' },
                    h('span', { className: 'kbctask-name' }, x.title),
                    h('span', { className: 'kbctask-state', 'data-state': x.state }, t(LABEL[x.state] || 'ctWaiting') + ' · ' + (x.endedAt === null ? t('ctSince') : t('ctTook')).split('{m}').join(String(minutes(x.startedAt, x.endedAt)))),
                    x.state === 'waiting' || x.state === 'running'
                      ? h('button', { type: 'button', className: 'kbctask-stop', 'data-kb': 'cloud-task-stop', disabled: busy !== '', onClick: () => stop(x.id) }, t('ctStop'))
                      : null),
                  x.steps.length === 0 && (x.state === 'waiting' || x.state === 'running' || x.state === 'stopping') ? h('p', { className: 'kbba-text' }, t('ctNoStep')) : null,
                  x.team !== null && typeof x.team === 'object' && Array.isArray(x.team.roles) && x.team.roles.length > 0
                    // A team (step 4): one line per role, its state, its last step in words, and what it used once the task is over.
                    ? h('ul', { className: 'kbctask-steps kbctask-roles', 'data-kb': 'cloud-task-roles', 'aria-label': t('ctTeamRoles') }, x.team.roles.map((r) => {
                        // The lead role is Kaby on the computer: its lines are Kaby's.
                        const mine = x.steps.filter((st) => st !== null && typeof st === 'object' && st.who === (r.lead === true ? 'Kaby' : r.id))
                        const work = mine.filter((st) => st.tool !== 'role_usage')
                        const used = mine.filter((st) => st.tool === 'role_usage').pop()
                        const over = x.state !== 'waiting' && x.state !== 'running' && x.state !== 'stopping'
                        const state = over ? t('ctRoleDone') : (work.length > 0 ? t('ctRoleWorking') : t('ctRoleWaiting'))
                        const last = work.length > 0 ? stepText(work[work.length - 1]) : ''
                        return h('li', { key: r.id, 'data-kb': 'cloud-task-role', 'data-role': r.id },
                          h('strong', null, r.id), ' · ' + state + (last !== '' ? ' · ' + last : '') + (used !== undefined ? ' · ' + stepText(used) : '') + (r.fellBack === true ? ' · ' + t('ctRoleDefault') : ''))
                      }))
                    : x.steps.length > 0 ? h('ul', { className: 'kbctask-steps' }, x.steps.slice(-4).map((st, i) => h('li', { key: i }, stepText(st)))) : null,
                  typeof x.answer === 'string' && x.answer !== '' ? h('p', { className: 'kbba-text', 'data-kb': 'cloud-task-answer' }, h('strong', null, t('ctAnswer')), ' ', x.answer.length > 280 ? x.answer.slice(0, 279) + '…' : x.answer) : null,
                  x.files.length > 0 ? h('p', { className: 'kbba-text', 'data-kb': 'cloud-task-files' }, h('strong', null, t('ctFiles')), ' ', x.files.map((f) => f.split('/').pop()).join(', ')) : null,
                  said[x.id] !== undefined ? h('p', { className: 'kbba-text', role: 'status' }, said[x.id]) : null)) : null)
            }
            // « Run in the cloud » on an AI Agent Team's sheet (step 4): kybernos-plugin draws what this seam gives, beside « Ask Kaby ». A box with the mission; the team goes with it to the
            // cloud computer the person chose in « Run on », and the card above follows it.
            const KbTeamCloud = ({ team }) => {
              const [open, setOpen] = React.useState(false)
              const [mission, setMission] = React.useState('')
              const [target, setTarget] = React.useState(undefined)
              const [state, setState] = React.useState({ busy: false, said: '', ok: false })
              const show = () => {
                setOpen(true); setState({ busy: false, said: '', ok: false })
                fetch('/kybernos-cloud/computer/target' + (typeof team.sessionId === 'string' && team.sessionId !== '' ? '?session=' + encodeURIComponent(team.sessionId) : ''), { cache: 'no-store', credentials: 'same-origin' }).then((r) => r.json()).then((j) => setTarget(j !== null && typeof j === 'object' && j.target !== null && typeof j.target === 'object' ? j.target : null)).catch(() => setTarget(null))
              }
              const send = () => {
                if (mission.trim() === '' || state.busy) return
                setState({ busy: true, said: '', ok: false })
                fetch('/kybernos-cloud/computer/team-task', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ team: team.id, mission: mission.trim(), ...(typeof team.sessionId === 'string' && team.sessionId !== '' ? { sessionId: team.sessionId } : {}) }) })
                  .then((r) => r.json()).catch(() => ({ ok: false, error: 'unreachable' }))
                  .then((j) => {
                    if (j !== null && typeof j === 'object' && j.ok === true) {
                      const fell = Array.isArray(j.roles_on_default_model) && j.roles_on_default_model.length > 0 ? ' ' + t('ctLaunchDefault').split('{r}').join(j.roles_on_default_model.join(', ')) : ''
                      setMission(''); setState({ busy: false, said: t('ctLaunchSent') + fell, ok: true })
                    } else setState({ busy: false, said: t('ctLaunchFailed').split('{why}').join(String(j && (j.hint || j.error) ? (j.hint || j.error) : 'refused')), ok: false })
                  })
              }
              const field = { width: '100%', boxSizing: 'border-box', minHeight: '96px', padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--dsw-alias-separator-primary, #3a3a3a)', background: 'transparent', color: 'inherit', font: 'inherit', resize: 'vertical' }
              return h(React.Fragment, null,
                h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kb': 'team-cloud-run', onClick: show }, t('ctLaunch')),
                open ? h('div', { role: 'presentation', onClick: (e) => { if (e.target === e.currentTarget && !state.busy) setOpen(false) }, style: { position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' } },
                  h('div', { role: 'dialog', 'aria-modal': 'true', 'aria-label': t('ctLaunchTitle').split('{name}').join(team.name), 'data-kb': 'team-cloud-box', style: { width: 'min(520px, 100%)', background: 'var(--dsw-alias-bg-primary, #1f1f1f)', color: 'var(--dsw-alias-label-primary, #eee)', borderRadius: '12px', padding: '18px', boxShadow: '0 12px 40px rgba(0,0,0,.4)', display: 'flex', flexDirection: 'column', gap: '10px', textAlign: 'start' } },
                    h('strong', { style: { fontSize: '15px' } }, t('ctLaunchTitle').split('{name}').join(team.name)),
                    target === undefined ? null : target === null
                      ? h('p', { className: 'kbba-text', 'data-kb': 'team-cloud-nocomputer', style: { margin: 0 } }, t('ctLaunchNoComputer'))
                      : h('p', { className: 'kbba-text', style: { margin: 0 } }, t('ctLaunchWhere').split('{c}').join(String(target.name || ''))),
                    h('label', { style: { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' } }, t('ctLaunchMission'),
                      h('textarea', { value: mission, maxLength: 18000, placeholder: t('ctLaunchPlaceholder'), 'data-kb': 'team-cloud-mission', onChange: (e) => setMission(e.target.value), style: field })),
                    state.said !== '' ? h('p', { role: 'status', 'data-kb': 'team-cloud-said', className: 'kbba-text', style: { margin: 0, color: state.ok ? 'var(--dsw-alias-state-success-primary, #8fd19e)' : 'var(--dsw-alias-state-error-primary, #f28b82)' } }, state.said) : null,
                    h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'flex-end' } },
                      h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', onClick: () => setOpen(false), disabled: state.busy }, t('ctLaunchCancel')),
                      h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kb': 'team-cloud-send', onClick: send, disabled: state.busy || mission.trim() === '' || target === null || target === undefined }, state.busy ? t('ctLaunchSending') : t('ctLaunchSend'))))) : null)
            }
            try { globalThis[Symbol.for('kybernos.teamSheetActions')] = (hh, team) => (team !== null && typeof team === 'object' && typeof team.id === 'string' && team.id !== '' ? h(KbTeamCloud, { key: 'kb-team-cloud', team: { id: team.id, name: typeof team.name === 'string' && team.name !== '' ? team.name : team.id } }) : null) } catch (e) { /* no button on the sheet */ }
            scope.effect(() => scope.slots.inject('conversation.input.dock', () => scope.slots.register(
              { name: 'conversation.input.dock', id: 'kybernos-cloud-tasks', order: 18 }, () => { try { return h(KbCloudTasks) } catch (e) { return null } })), 'kybernos-cloud: the cloud tasks, above the message box')
          })
        } catch (e) { /* no slots: no card */ }

        // ── The failure row of a turn (`conversation.chat.node`, key `turn-error`) ─────────────────────────────────────────────────────────────
        // DSH words a failed turn from the engine's own message: « no adapter registered for provider "kybernos" » when the cloud models are gone (the connection was
        // ended or never made) and « Request quota exhausted. QUOTA » for a team that has no plan. Neither tells the person what to do. The slot is keyed and the engine
        // documents that a later entry for a key shadows the shipped one (lowest priority renders), so this wraps the SHIPPED component: every other failure is drawn by it,
        // untouched, and for these two it is drawn with a sentence (and no code badge) and an action beside it.
        const KB_NO_ADAPTER = /no adapter registered for provider "kybernos"/
        // A person removed from a team (or who left it) keeps the team's id in the model route until DSH reads the account again; the server answers every model call 404 `workspace_not_found`
        // and the engine writes the raw body (recette L2-05). The sentence says what happened; the host is asked to read the account at once (it then falls back to a space the person is in).
        const KB_TEAM_GONE = /workspace_not_found|No such workspace in `?x-kybernos-workspace/
        // The host refused a turn whose model route still names the previous team (a switch made while the server did not answer, recette L3-76): its sentence is « Your messages would be
        // billed to <team>. Try again. », word for word, so the row can say it in the person's language.
        const KB_ROUTE_STALE = /^Your messages would be billed to (.+)\. Try again\.$/
        // A model whose provider the workspace has not accepted yet (server ADR 0048): the server answers 403 `provider_not_accepted`, DSH classes every 403 as AUTH and its row then
        // says « API key is invalid » in its own fixed words, which sent people looking for a key (golden recette H.2 and K.27, 2026-12-09). The row says what it is, and opens the page
        // whose banner accepts it (Settings › AI Providers and Models).
        const KB_PROVIDER_NOT_ACCEPTED = /provider_not_accepted|has to be accepted by this workspace/
        // Phone runtime (kybernos-no-process): its own signatures are safe to recognise anywhere. A bare EPERM is not: on a computer it can be an OS, filesystem or sandbox refusal.
        const KB_PHONE_NO_PROCESS = /\bkybernos-no-process\b|this device cannot create processes|no processes on this device|cannot run on this phone|cannot start external programs/i
        const phoneRuntime = () => {
          try {
            const nav = typeof window !== 'undefined' && window.navigator !== undefined && window.navigator !== null ? window.navigator : (typeof navigator !== 'undefined' ? navigator : null)
            const ua = nav !== null ? String(nav.userAgent || '') : ''
            if (/\bKybernosHost\/\S+ \((ios|android)\)/.test(ua)) return true
            return typeof window !== 'undefined' && window.__KB_APP__ !== undefined && window.__KB_APP__ !== null
          } catch (e) { return false }
        }
        // Opens the native « where Kybernos runs » screen ONLY when a real door is declared: either the Kaby bridge lists `where` in shell().screens with openSettings('where'),
        // or the app user agent declares `where` in KybernosCaps and `kybernos://where` can be opened. Returns null otherwise (never a dead button, never automatic routing).
        const whereScreenDoor = () => {
          try {
            const app = typeof window !== 'undefined' ? window.__KB_APP__ : null
            if (app !== undefined && app !== null && typeof app.shell === 'function' && typeof app.openSettings === 'function') {
              const sh = app.shell()
              const screens = sh !== undefined && sh !== null && Array.isArray(sh.screens) ? sh.screens : []
              if (screens.indexOf('where') >= 0) return () => { try { app.openSettings('where') } catch (e) { /* shell unavailable */ } }
            }
          } catch (e) { /* bridge unavailable */ }
          try {
            const nav = typeof window !== 'undefined' && window.navigator !== undefined && window.navigator !== null ? window.navigator : (typeof navigator !== 'undefined' ? navigator : null)
            const ua = nav !== null ? String(nav.userAgent || '') : ''
            const onApp = /\bKybernosHost\/\S+ \((ios|android)\)/.test(ua)
            const m = onApp ? /(?:^|\s)KybernosCaps\/([a-z][a-z0-9,-]{0,63})(?=\s|$)/.exec(ua) : null
            const hasWhere = m !== null && m[1].split(',').indexOf('where') >= 0
            const canAssign = typeof window !== 'undefined' && window.location !== undefined && window.location !== null && typeof window.location.assign === 'function'
            if (hasWhere && canAssign) return () => { try { window.location.assign('kybernos://where') } catch (e) { /* deep link unavailable */ } }
          } catch (e) { /* deep link unavailable */ }
          return null
        }
        // The failure is recent enough to be worth a read of the account (an old row in a chat's history is only worded, never acted on).
        const failureIsRecent = (data) => { const at = typeof data.time === 'number' ? data.time : Date.parse(String(data.time)); return Number.isFinite(at) ? Date.now() - at < 10 * 60 * 1000 : true }
        const turnErrorRow = (Shipped) => {
          const KbTurnError = (props) => {
            const data = props !== null && props !== undefined && props.node !== null && props.node !== undefined && props.node.data !== null && typeof props.node.data === 'object' ? props.node.data : {}
            const noAdapter = typeof data.message === 'string' && KB_NO_ADAPTER.test(data.message)
            const teamGone = typeof data.message === 'string' && KB_TEAM_GONE.test(data.message)
            const staleRoute = typeof data.message === 'string' ? KB_ROUTE_STALE.exec(data.message) : null
            const phoneNoProcess = (typeof data.message === 'string' && KB_PHONE_NO_PROCESS.test(data.message)) || (data.code === 'EPERM' && phoneRuntime())
            const quotaRefused = data.code === 'QUOTA'
            // The network, or the model's server, went away and the engine's own retries are over: its row said « Connection error.: other side closed (UND_ERR_SOCKET) TRANSPORT » (R22-87).
            const connectionCut = data.code === 'TRANSPORT' || data.code === 'TIMEOUT'
            const notAccepted = typeof data.message === 'string' && KB_PROVIDER_NOT_ACCEPTED.test(data.message)
            const factsPair = React.useState(null)
            const facts = factsPair[0]
            const setFacts = factsPair[1]
            // The space DSH is in once the account has been read again after a removal (its name goes into the sentence).
            const nowPair = React.useState(null)
            const nowIn = nowPair[0]
            const setNowIn = nowPair[1]
            // True once the account has been read again and this DSH is a team's own whose team the person is no longer in: the sentence then says so and offers the way out.
            const leftPair = React.useState(false)
            const left = leftPair[0]
            const setLeft = leftPair[1]
            React.useEffect(() => {
              if (teamGone !== true || failureIsRecent(data) !== true) return undefined
              let on = true
              callLocal('/refresh', 'POST', { max_age_ms: HOST_REFRESH_ACTION_GAP_MS }).then((r) => {
                try { window.dispatchEvent(new Event('kybernos-cloud:profile-changed')) } catch (e) { /* no window events here */ }
                const st = r !== null && r !== undefined && r.state !== null && typeof r.state === 'object' ? r.state : null
                const spaces = st !== null && Array.isArray(st.workspaces) ? st.workspaces : []
                const here = spaces.filter((w) => w !== null && typeof w === 'object' && w.id === st.active_workspace_id)[0]
                if (on === true && here !== undefined) setNowIn(espaceVue(here, t).name)
                if (on === true && teamLeft(st) === true) setLeft(true)
              }).catch(() => null)
              return () => { on = false }
            }, [teamGone, data.seq])
            React.useEffect(() => {
              if (quotaRefused !== true) return undefined
              let on = true
              callLocal('/quota', 'GET').then((r) => { if (on === true) setFacts(r) }).catch(() => null)
              return () => { on = false }
            }, [quotaRefused])
            let say = null
            if (teamGone === true && left === true) {
              // A team's own DSH answers its team for good and nothing moves it: sending again cannot work here. The way on is the person's own space, in its own window.
              say = { text: t('rowTeamLeft'), label: t('rowTeamLeftOpen'), run: () => { try { window.dispatchEvent(new Event('kybernos-cloud:open-personal')) } catch (e) { /* Event absent */ } } }
            } else if (teamGone === true) {
              say = { text: nowIn !== null && nowIn !== '' ? quotaFill(t('rowTeamGoneNow'), { name: nowIn }) : t('rowTeamGone'), label: null, run: null }
            } else if (staleRoute !== null) {
              say = { text: quotaFill(t('rowRouteStale'), { name: staleRoute[1] }), label: null, run: null }
            } else if (phoneNoProcess === true) {
              const openWhere = whereScreenDoor()
              say = { text: t('rowPhoneNoProcess'), label: openWhere !== null ? t('rowPhoneConnectComputer') : null, run: openWhere }
            } else if (connectionCut === true) {
              say = { text: t('rowConnectionCut'), label: null, run: null }
            } else if (notAccepted === true) {
              say = { text: t('rowProviderNotAccepted'), label: t('rowProviderNotAcceptedOpen'), run: () => { ouvrirReglagesCompte('AI Providers and Models', 'kybernos-models') } }
            } else if (noAdapter === true) {
              say = { text: t('rowNoAdapter'), label: t('footSignInAgain'), run: () => { try { window.dispatchEvent(new Event('kybernos-cloud:open')) } catch (e) { /* Event absent */ } } }
            } else if (quotaRefused === true && facts !== null && facts !== undefined && facts.ok === true && facts.no_plan === true) {
              const verdict = quotaNoticeText(facts, t)
              if (verdict !== null) say = { text: verdict.text, label: verdict.action === true ? t(verdict.label) : null, run: () => { try { window.dispatchEvent(new CustomEvent('kybernos-cloud:plan', { detail: { workspace_id: facts.workspace.id } })) } catch (e) { /* CustomEvent absent */ } } }
            } else if (quotaRefused === true && facts !== null && facts !== undefined && facts.ok === true && facts.no_plan !== true && facts.payment_blocked !== true) {
              // A window used up: the row keeps saying which one and when it comes back after the toast has gone (the toast's own « or add credits » is not repeated here), with the way
              // to a higher level beside it: the Upgrade dialog when it is mounted, else the plan page.
              const verdict = quotaNoticeText(facts, t, undefined, false)
              if (verdict !== null) {
                say = { text: verdict.text, label: verdict.action === true ? t('planChoose') : null, run: () => {
                  try { const u = window.__KB_UPGRADE__; if (u !== undefined && u !== null && typeof u.open === 'function') { u.open(); return } } catch (e) { /* the dialog is not mounted */ }
                  try { window.dispatchEvent(new CustomEvent('kybernos-cloud:plan', { detail: { workspace_id: facts.workspace.id } })) } catch (e) { /* CustomEvent absent */ }
                } }
              }
            }
            // Golden recette K.27 & l6-nonreg-02: match the error code (not the OpenAI type, which is "insufficient_quota" for every 402 including budget_not_configured).
            if (say === null && quotaRefused === true && typeof data.message === 'string' && facts !== null && facts !== undefined && facts.ok === true && facts.no_plan !== true && facts.payment_blocked !== true) {
              if (/"code"\s*:\s*"budget_not_configured"/.test(data.message)) {
                say = { text: t('rowNoBudgetConfigured'), label: null, run: null }
              } else if (/"code"\s*:\s*"insufficient_quota"/.test(data.message) || (!/"code"\s*:/.test(data.message) && /insufficient_quota/.test(data.message))) {
                say = { text: t('rowTooDearForBudget'), label: null, run: null }
              }
            }
            if (say === null) return h(Shipped, props)
            // The shipped row, with the sentence in place of the engine's words (no code: it would show the engine's code next to ours).
            const own = Object.assign({}, props, { node: Object.assign({}, props.node, { data: Object.assign({}, data, { code: undefined, message: say.text }) }) })
            return h('div', { className: 'kbtr', 'data-kb': 'turn-error-kb' },
              h(Shipped, own),
              say.label !== null ? h('button', { type: 'button', className: 'kbtr-act', 'data-kb': 'turn-error-action', onClick: say.run }, say.label) : null)
          }
          return KbTurnError
        }
        // ── The retry row of a turn (`conversation.chat.node`, key `model-retry`) ──────────────────────────────────────────────────────────────
        // While the account server is down a chat showed only the engine's « Retrying model request (5/5) · 12s »: nothing says that the cause is the server, nor which one. The
        // row is a keyed entry like the failure row, so it is wrapped the same way. Only when the model route is Kybernos's, the attempt is waiting, and the host says the server
        // does not answer (its quota read, the one the footer makes every two minutes: `injoignable` + the server's label and host), the engine's label is replaced by a sentence
        // that names the server and says that DSH keeps trying; the count, the countdown and the details are still drawn by the shipped row. One look at the host per attempt.
        const modelRetryRow = (Shipped) => {
          const KbModelRetry = (props) => {
            const data = props !== null && props !== undefined && props.node !== null && props.node !== undefined && props.node.data !== null && typeof props.node.data === 'object' ? props.node.data : {}
            const current = data.current !== null && data.current !== undefined && typeof data.current === 'object' ? data.current : {}
            const watch = current.provider === 'kybernos' && current.retryState === 'scheduled'
            const downPair = React.useState(null)
            const down = downPair[0]
            const setDown = downPair[1]
            React.useEffect(() => {
              if (watch !== true) { setDown(null); return undefined }
              let on = true
              callLocal('/quota', 'GET').then((r) => { if (on === true) setDown(serverDownNote(r, t, 'rowRetryDown')) }).catch(() => { if (on === true) setDown(null) })
              return () => { on = false }
            }, [watch, current.retry])
            if (watch !== true || down === null) return h(Shipped, props)
            // The engine's translator, but for the label of a waiting attempt (the status line is « {label} ({retry}/{maximum}) · {seconds}s »).
            const own = Object.assign({}, props, { t: (key, params) => (key === 'message.retry.active' ? down.text : props.t(key, params)) })
            return h('div', { className: 'kbtr', 'data-kb': 'retry-kb' },
              h(Shipped, own),
              down.canSwitch === true ? h('button', { type: 'button', className: 'kbtr-act', 'data-kb': 'retry-switch', onClick: () => { try { window.dispatchEvent(new Event('kybernos-cloud:servers')) } catch (e) { /* Event absent */ } } }, t('srvSwitch')) : null)
          }
          return KbModelRetry
        }
        // A keyed row of the engine's chat is wrapped, never replaced: the slot documents that a later entry for a key shadows the shipped one (the lowest priority renders), so ours
        // is registered for the same key with the shipped component inside. `wrap(Shipped)` gives the component; the shipped entry's own locale rides along so it keeps its translator.
        const wrapKeyedRow = (key, wrap) => () => {
          let unregister = null
          const attach = () => {
            if (unregister !== null) return
            try {
              // The shipped entry has no priority (0); a wrapper of ours (a second mount of the slot) is at -1 and is never wrapped again.
              const shipped = slots.entries('conversation.chat.node').filter((e) => e !== null && e !== undefined && e.options !== undefined && e.options.key === key && (e.options.priority === undefined || e.options.priority === 0))[0]
              if (shipped === undefined || shipped.component === null || shipped.component === undefined) return
              unregister = slots.register(Object.assign({ name: 'conversation.chat.node', key: key, priority: -1 }, shipped.locale !== undefined ? { locale: shipped.locale } : {}), wrap(shipped.component))
            } catch (e) { unregister = null /* the shipped row stays: nothing is lost */ }
          }
          attach()
          let unsubscribe = null
          // The shipped entry may register after this one: look again whenever the slot's entries change, until it is wrapped.
          try { unsubscribe = slots.subscribe('conversation.chat.node', attach) } catch (e) { unsubscribe = null }
          return () => {
            try { if (unsubscribe !== null) unsubscribe() } catch (e) { /* gone */ }
            try { if (unregister !== null) unregister() } catch (e) { /* gone */ }
            unregister = null
          }
        }
        ctx.effect(() => slots.inject('conversation.chat.node', wrapKeyedRow('turn-error', turnErrorRow)), 'kybernos-cloud: failure row of a turn')
        ctx.effect(() => slots.inject('conversation.chat.node', wrapKeyedRow('model-retry', modelRetryRow)), 'kybernos-cloud: model retry row')

        // ── The « Kybernos » section of DSH's Settings ────────────────────────────────────────────────────────────
        // What stays on THIS computer: the custom instructions (a marked section of <DSH home>/AGENTS.md, read by every agent), the re-import of the active
        // server's model catalogue and the send of the DSH chats' directory (project and date, never the content). The account's own pages (profile,
        // security, devices, data, support) are the server's embedded pages, opened from the footer menu: nothing of them is here. The section shows whether
        // the person is connected or not: the instructions need no server, the two other actions say so when signed out.
        const KY_INSTR_MAX = 2000
        /**
         * « How Kaby works for you »: the instruction the person's field adds to new chats (`ai.guidance` of the pack, kept by kybernos-plugin).
         * They read it here, edit it or remove it. Nothing is drawn when no field is chosen, or on a host that has no such route.
         */
        const KyGuidance = (props) => {
          const t = props.t
          const [data, setData] = React.useState(null)
          const [text, setText] = React.useState('')
          const [state, setState] = React.useState('idle')
          const take = (j) => {
            const own = typeof j.guidance === 'string' ? j.guidance : null
            const pack = typeof j.packGuidance === 'string' ? j.packGuidance : ''
            setData({ own: own, pack: pack })
            setText(own !== null ? own : pack)
          }
          const read = async () => {
            try {
              const j = await (await fetch('/kybernos/onboarding', { credentials: 'same-origin', cache: 'no-store' })).json()
              if (j !== null && typeof j === 'object' && j.ok === true && (typeof j.packGuidance === 'string' || typeof j.guidance === 'string')) take(j)
            } catch (e) { /* an older host: no card */ }
          }
          React.useEffect(() => { void read() }, [])
          if (data === null) return null
          const keep = async (value) => {
            setState('busy')
            let ok = false
            try {
              const j = await (await fetch('/kybernos/onboarding', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'guidance', guidance: value }) })).json()
              ok = j !== null && typeof j === 'object' && j.ok === true
            } catch (e) { ok = false }
            if (ok) await read()
            setState(ok ? 'saved' : 'failed')
          }
          const shown = data.own !== null ? data.own : data.pack
          const dirty = text !== shown
          const button = (cls, name, label, off, onClick) => h('button', { type: 'button', className: 'kbm-btn kbm-btn-md' + cls, 'data-kb': name, disabled: off || state === 'busy', onClick: onClick }, label)
          return h('div', { className: 'kbl-card', 'data-kb': 'ky-guidance' },
            h('div', { className: 'kbl-ct' }, h('span', { className: 'kbl-ctt' }, h('strong', null, t('kyFieldTitle')), h('span', { className: 'kbl-cts' }, t('kyFieldSub')))),
            h('textarea', { className: 'kbl-area', rows: 5, maxLength: 600, value: text, dir: 'auto', 'aria-label': t('kyFieldTitle'), 'data-kb': 'ky-guid-field', disabled: state === 'busy', onChange: (e) => { setText(e.target.value); setState('idle') } }),
            h('div', { className: 'kbl-count' }, String(text.length) + ' / 600'),
            h('p', { className: 'kbm-setform-unavailable kbl-note' }, data.own === '' ? t('kyGuidRemoved') : t('kyGuidNote')),
            state === 'failed' ? h('p', { className: 'kbm-setfield-invalid kbl-note', role: 'alert' }, String(t('kyInstrErr')).replace('{why}', t('kyWhyWrite'))) : null,
            h('div', { className: 'kbl-actions' },
              button(' kbm-btn-primary', 'ky-guid-save', t('kySave'), !dirty, () => { void keep(text) }),
              button(' kbm-btn-outline', 'ky-guid-remove', t('kyGuidRemove'), data.own === '', () => { void keep('') }),
              data.own !== null ? button('', 'ky-guid-reset', t('kyGuidReset'), false, () => { void keep(null) }) : null,
              state === 'saved' ? h('span', { className: 'kbl-ok' }, t('kySaved')) : null))
        }
        /**
         * The person's own instructions, in ONE place: « Your field » (`ai.guidance`), the custom instructions (the marked section of <DSH home>/AGENTS.md) and the
         * section Kaby suggests. They are drawn on Kaby's sheet in Agent Teams (page « Instructions », through `window.__KB_KY_INSTR__.panel()`).
         * The same storage as before: nothing is copied.
         */
        const KyInstructions = (props) => {
          const inline = props !== null && props !== undefined && props.inline === true
          const [text, setText] = React.useState('')
          const [saved, setSaved] = React.useState('')
          const [file, setFile] = React.useState('')
          const [instr, setInstr] = React.useState('loading')
          const [instrErr, setInstrErr] = React.useState('')
          const [flash, setFlash] = React.useState(false)
          const [busy, setBusy] = React.useState('')
          // The section Kaby suggests for the instructions (a ledger of the core plugin): it waits here for Add, Edit or Discard.
          const [sug, setSug] = React.useState(null)
          const [sugEdit, setSugEdit] = React.useState(null)
          const live = React.useRef(true)
          React.useEffect(() => () => { live.current = false }, [])

          React.useEffect(() => {
            let alive = true
            callLocal('/instructions', 'GET').then((r) => {
              if (alive !== true) return
              if (r !== null && r.ok === true && typeof r.file === 'string' && typeof r.text === 'string') {
                setFile(r.file); setText(r.text); setSaved(r.text); setInstr('ready')
              } else {
                setInstr(r !== null && r.error === 'markers-damaged' ? 'damaged' : 'unavailable')
              }
            }).catch(() => { if (alive === true) setInstr('unavailable') })
            return () => { alive = false }
          }, [])

          React.useEffect(() => {
            let alive = true
            fetch('/kybernos/suggestions?kind=instructions', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => {
              if (alive === true && j !== null && typeof j === 'object' && j.ok === true && Array.isArray(j.items) && j.items.length > 0) setSug(j.items[j.items.length - 1])
            }).catch(() => { /* an older host without the route: no suggestion */ })
            return () => { alive = false }
          }, [])
          const resolveSug = (id) => { try { fetch('/kybernos/suggestions', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'resolve', id: id }) }).catch(() => null) } catch (e) { /* the ledger keeps it: it is offered again */ } }
          // Add keeps the text as a section of the instructions, under a heading and the date, through the same Save as a typed text; too long for the box, it stays to be edited.
          const addSug = async () => {
            if (sug === null || busy !== '' || instr !== 'ready') return
            const body = sugEdit !== null ? sugEdit : sug.text
            const head = '# ' + t('kySugHeading') + ' (' + new Date().toISOString().slice(0, 10) + ')'
            const next = (text.trim() === '' ? '' : text.trim() + '\n\n') + head + '\n' + body.trim()
            if (next.length > KY_INSTR_MAX) { setInstrErr('too-long'); if (sugEdit === null) setSugEdit(sug.text); return }
            setBusy('save'); setInstrErr('')
            let r = null
            try { r = await callLocal('/instructions/save', 'POST', { text: next }) } catch (e) { r = null }
            if (live.current !== true) return
            setBusy('')
            if (r !== null && r.ok === true) {
              const kept = next.replace(/\r\n/g, '\n').trim()
              setText(kept); setSaved(kept); setFlash(true); resolveSug(sug.id); setSug(null); setSugEdit(null)
            } else setInstrErr(r !== null && typeof r.error === 'string' ? r.error : 'write-failed')
          }
          const dirty = instr === 'ready' && text !== saved
          const save = async () => {
            if (dirty !== true || busy !== '') return
            setBusy('save'); setInstrErr(''); setFlash(false)
            let r = null
            try { r = await callLocal('/instructions/save', 'POST', { text: text }) } catch (e) { r = null }
            if (live.current !== true) return
            setBusy('')
            if (r !== null && r.ok === true) {
              // The host trims the text: what is kept is what the field then shows.
              const kept = text.replace(/\r\n/g, '\n').trim()
              setText(kept); setSaved(kept); setFlash(true)
            } else {
              setInstrErr(r !== null && typeof r.error === 'string' ? r.error : 'write-failed')
            }
          }
          const instrWhy = (code) => {
            if (code === 'reserved') return t('kyWhyReserved')
            if (code === 'markers-damaged') return t('kyWhyDamaged')
            if (code === 'too-long') return quotaFill(t('kyWhyLong'), { max: KY_INSTR_MAX })
            if (code === 'unreadable') return t('kyWhyUnreadable')
            return t('kyWhyWrite')
          }
          // The pages that quote the instructions (the note on every other agent's Instructions page) read them again when they change here.
          React.useEffect(() => { try { window.dispatchEvent(new Event('kb-ky-instructions')) } catch (e) { /* no window */ } }, [saved])

          return h('div', { className: 'kbl-page kbl-ins', 'data-kb': 'ky-instr-panel' },
            inline ? null : h('div', { className: 'kbl-banner', role: 'note', 'data-kb': 'ky-instr-moved' }, h('span', null, h('strong', null, t('kyMovedBanner')), ' ', t('kyMovedBannerNote'))),
            h(KyGuidance, { t: t }),

            h('div', { className: 'kbl-card', 'data-kb': 'ky-instructions' },
              h('div', { className: 'kbl-ct' },
                h('span', { className: 'kbl-ctt' }, h('strong', null, t('kyInstrTitle')), h('span', { className: 'kbl-cts' }, t('kyInstrSub'))),
                h('span', { className: 'kbl-badge', 'data-kb': 'ky-instr-shared' }, t('kyShared'))),
              h('textarea', {
                className: 'kbl-area', rows: 6, maxLength: KY_INSTR_MAX, value: text, placeholder: t('kyInstrPh'),
                disabled: instr !== 'ready' || busy === 'save', 'data-kb': 'ky-instr-field',
                onChange: (e) => { setText(e.target.value); setFlash(false) },
              }),
              h('div', { className: 'kbl-count' }, String(text.length) + ' / ' + String(KY_INSTR_MAX)),
              h('p', { className: 'kbm-setform-unavailable kbl-note', 'data-kb': 'ky-instr-note', title: instr === 'ready' ? String(file) : undefined },
                instr === 'ready' ? quotaFill(t('kyInstrNote'), { file: file })
                  : (instr === 'damaged' ? t('kyWhyDamaged') : (instr === 'loading' ? t('loading') : t('kyInstrNone')))),
              instrErr === '' ? null : h('p', { className: 'kbm-setfield-invalid kbl-note', 'data-kb': 'ky-instr-error' }, quotaFill(t('kyInstrErr'), { why: instrWhy(instrErr) })),
              h('div', { className: 'kbl-actions' },
                h('button', {
                  type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', disabled: dirty !== true || busy === 'save',
                  'data-kb': 'ky-instr-save', onClick: () => { void save() },
                }, busy === 'save' ? t('kySaving') : t('kySave')),
                flash === true ? h('span', { className: 'kbl-ok', 'data-kb': 'ky-instr-saved' }, t('kySaved')) : null)),

            sug === null ? null : h('div', { className: 'kbl-card kbl-sug', 'data-kb': 'ky-instr-suggested' },
              h('div', { className: 'kbl-sugh' }, h('i', { className: 'kb-ping', 'aria-hidden': 'true' }), h('b', null, t('kySugTitle')), h('span', { className: 'kbl-count' }, String((sugEdit !== null ? sugEdit : sug.text).length) + ' / ' + String(KY_INSTR_MAX))),
              sugEdit !== null
                ? h('textarea', { className: 'kbl-area', rows: 5, maxLength: KY_INSTR_MAX, value: sugEdit, 'data-kb': 'ky-sug-field', onChange: (e) => setSugEdit(e.target.value) })
                : h('pre', { className: 'kbl-sugtext', 'data-kb': 'ky-sug-text' }, sug.text),
              h('p', { className: 'kbm-setform-unavailable kbl-note' }, t('kySugNote')),
              h('div', { className: 'kbl-actions' },
                h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', disabled: busy !== '' || instr !== 'ready', 'data-kb': 'ky-sug-add', onClick: () => { void addSug() } }, t('kySugAddMine')),
                h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kb': 'ky-sug-edit', onClick: () => setSugEdit(sugEdit === null ? sug.text : null) }, t('kySugEdit')),
                h('button', { type: 'button', className: 'kbm-btn kbm-btn-md', 'data-kb': 'ky-sug-discard', onClick: () => { resolveSug(sug.id); setSug(null); setSugEdit(null) } }, t('kySugNotNow'))))
          )
        }
        /** What other pages need of the custom instructions: their text now (null when unreadable), and the panel above. */
        const kyInstrSeam = { v: 1, panel: () => KyInstructions, read: async () => { try { const r = await callLocal('/instructions', 'GET'); return r !== null && r.ok === true && typeof r.text === 'string' ? r.text : null } catch (e) { return null } } }
        ctx.effect(() => { try { window.__KB_KY_INSTR__ = kyInstrSeam } catch (e) { return undefined } return () => { try { if (window.__KB_KY_INSTR__ === kyInstrSeam) delete window.__KB_KY_INSTR__ } catch (e) { /* gone */ } } }, 'kybernos-cloud: the person\'s instructions, for Kaby\'s sheet')

        // ── What stayed on this computer for the account (2026-12-06) ─────────────────────────────────────────────────────────────────────────
        // Settings › Memory & context › « Kybernos » is gone (owner: « devient inutile, tout a fusionné dans d'autres surfaces »). What it held went:
        //   - the person's instructions: Kaby's sheet › Instructions (it only pointed there already, `window.__KB_KY_INSTR__.panel()`);
        //   - the models of the plan (count, last import, Re-import): Settings › My account, under the plan;
        //   - « Send Kybernos chats » (the titles and dates, to the web app's list): Settings › My account › Your data.
        // The same host routes as before (/status, /models/sync, /chats/push); nothing is copied.
        const useKyLocal = () => {
          const [conn, setConn] = React.useState('loading')
          const [models, setModels] = React.useState(null)
          const [lastPush, setLastPush] = React.useState(null)
          const [busy, setBusy] = React.useState('')
          const [fail, setFail] = React.useState({ models: false, chats: false })
          const live = React.useRef(true)
          React.useEffect(() => () => { live.current = false }, [])
          const readStatus = React.useCallback(async () => {
            let st = null
            try { st = await callLocal('/status', 'GET') } catch (e) { st = null }
            if (live.current !== true) return
            if (st !== null && st.connected === true) {
              const s = st.state !== undefined && st.state !== null ? st.state : {}
              setConn('in')
              setModels(s.models !== undefined ? s.models : null)
              setLastPush(s.chats_last_push !== undefined ? s.chats_last_push : null)
            } else setConn('out')
          }, [])
          React.useEffect(() => { void readStatus() }, [readStatus])
          const run = async (which, path) => {
            if (busy !== '' || conn !== 'in') return
            setBusy(which)
            setFail((f) => Object.assign({}, f, { [which]: false }))
            let bad = false
            try { const r = await callLocal(path, 'POST'); bad = r === null || r.ok !== true } catch (e) { bad = true }
            await readStatus()
            if (live.current !== true) return
            setFail((f) => Object.assign({}, f, { [which]: bad }))
            setBusy('')
          }
          return { conn, models, lastPush, busy, fail, run }
        }

        // ── Settings › Account: « My account » and « Referral » (the person's single entry point, 2026-11-26) ──────────────────────────────
        // Read through the host (the device token never reaches this page). What commits the account (password, second factor, signing a device out,
        // export, deletion, payment) stays on the web: the buttons marked ↗ open the browser, already signed in (the console link).

        /** One read of a page from the host. The answer on screen stays while a newer one is asked for; it is asked again when the window comes back
         *  (the person may have just changed something in the browser). */
        const useAccountRead = (path) => {
          const [data, setData] = React.useState(null)
          const [turn, setTurn] = React.useState(0)
          const again = React.useCallback(() => setTurn((n) => n + 1), [])
          React.useEffect(() => {
            let alive = true
            callLocal(path, 'GET').then((r) => { if (alive === true) setData(r) }).catch(() => { if (alive === true) setData({ ok: false, error: 'unreadable' }) })
            return () => { alive = false }
          }, [path, turn])
          React.useEffect(() => {
            window.addEventListener('focus', again)
            return () => { window.removeEventListener('focus', again) }
          }, [again])
          return [data, again]
        }
        /** Opens a page of the account in the browser, and says what came of it (a toast: the button may be far from any fixed place). */
        const openOnWeb = (section, workspaceId) => {
          askAccountPage(section, workspaceId).then((r) => {
            if (r !== null && r !== undefined && r.ok === true) {
              pageToast(t(r.opened === true || openHandedLink(r.url) === true ? 'accountOpened' : 'accountPopupBlocked'))
              return
            }
            if (r !== null && r !== undefined && r.status === 'revoked') { pageToast(t('sessionEnded')); return }
            const unreachable = serverDownNote(r, t)
            if (unreachable !== null) { pageToast(unreachable.text); return }
            pageToast(t(r !== null && r !== undefined && r.error === 'email_not_verified' ? 'accountNeedsVerify' : 'accountOpenFail'))
          }).catch(() => pageToast(t('accountOpenFail')))
        }
        const accButton = (key, label, onClick, kind, extra) => h('button', Object.assign({ type: 'button', className: kind === 'primary' || kind === 'quiet' || kind === 'danger' ? 'kbl-btn ' + kind : 'kbl-btn', 'data-kb': key, onClick }, extra), label)
        /** A button that leaves for the browser, marked ↗. */
        const webButton = (key, label, section, kind, workspaceId) => accButton(key, h(React.Fragment, null, label, h('span', { 'aria-hidden': 'true' }, ' ↗')), () => openOnWeb(section, workspaceId), kind, { 'data-web': section, title: t('myaWebHint') })
        /** A row as DSH's General page draws one. `short`: its right side is a word (a tag, an amount) and stays beside the label on a phone too. */
        const accRow = (key, title, desc, control, short) => h('div', { key, className: short === true ? 'kbl-row short' : 'kbl-row', 'data-kb': key },
          h('div', { className: 'kbl-rowtext' }, h('div', { className: 'kbl-rowtitle' }, title), desc === null ? null : h('div', { className: 'kbl-rowdesc' }, desc)),
          control === null ? null : h('div', { className: 'kbl-rowctl' }, control))
        const accSection = (key, title, text, ...rows) => h('section', { className: 'kbl-sec', 'data-kb': key },
          h('h3', { className: 'kbl-subtitle' }, title), h('p', { className: 'kbl-subtext' }, text), ...rows)
        const accTag = (text, on, kb) => h('span', { key: text, className: on === true ? 'kbl-tag on' : 'kbl-tag', 'data-kb': kb }, text)
        /** The card of the Servers page: a mark, a name and a line, tags, one action. */
        const accCard = ({ kb, mark, name, text, tags, action, state }) => h('div', { className: 'kbl-hero', 'data-kb': kb, 'data-state': state },
          h('span', { className: 'kbl-tile', 'aria-hidden': 'true' }, mark),
          h('div', { className: 'kbl-who' },
            h('div', { className: 'kbl-name' }, name),
            text === undefined || text === '' ? null : h('div', { className: 'kbl-role' }, text),
            tags === undefined || tags.length === 0 ? null : h('div', { className: 'kbl-tags' }, ...tags)),
          action === undefined ? null : h('div', { className: 'kbl-rowctl' }, action))
        const accSmall = (key, ...kids) => h('p', { className: 'kbl-small', 'data-kb': key }, ...kids)
        // True where the Suite's « ? » card does not exist (read at render time): only then is the page's description drawn under its title.
        const noHelpCard = () => { try { return !(typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help) } catch (e) { return true } }
        // The head is made where the page is, with its card named in full: scripts/test-help.mjs looks for the name there.
        const accPage = (kb, head, lead, ...kids) => h('div', { className: 'kbl-page kbl-acc', 'data-kb': kb },
          h('div', { className: 'kbl-head' }, head, noHelpCard() ? h('p', { className: 'kb8-sub' }, lead) : null),
          ...kids)
        /** A day as these pages say it: « 26 Nov » this year, with the year otherwise; `long` spells the month out, with the year. Null for no date. */
        const accDay = (iso, long) => {
          const d = typeof iso === 'string' ? new Date(iso) : null
          if (d === null || Number.isNaN(d.getTime())) return null
          const l = lang()
          const shape = long === true ? { day: 'numeric', month: 'long', year: 'numeric' }
            : (d.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })
          return d.toLocaleDateString(l === 'en' ? 'en-GB' : l === 'fr' ? 'fr-FR' : l, shape)
        }
        /** When a device was last used: « today » or « yesterday » (by this device's calendar), else the day. */
        const accLastUsed = (iso) => {
          const day = accDay(iso)
          if (day === null) return null
          const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
          const days = Math.round((midnight(new Date()) - midnight(new Date(iso))) / 86400000)
          return days === 0 ? t('myaUsedToday') : (days === 1 ? t('myaUsedYesterday') : quotaFill(t('myaLastUsed'), { date: day }))
        }
        /** A sum of dollars as the server wrote it, with two decimals at least and never rounded. */
        const accMoney = (usd) => {
          const [whole, part = ''] = String(usd).split('.')
          const kept = part.replace(/0+$/, '')
          return '$' + whole + '.' + (kept.length < 2 ? (kept + '00').slice(0, 2) : kept)
        }
        /** What a page shows while it has nothing of its own to show: loading, signed out, or a read that failed (the silent server is named). Null once the read answered. */
        const accStateCard = (data, again, words) => {
          if (data !== null && data.ok === true) return null
          if (data === null) return h('p', { className: 'kbl-small', role: 'status', 'data-kb': 'acc-state' }, words.loading)
          if (data.connected === false) {
            return h('div', { role: 'status' }, accCard({ kb: 'acc-state', mark: '!', name: t('myaOut'), text: data.status === 'revoked' ? t('sessionEnded') : words.signedOut }))
          }
          const unreachable = serverDownNote(data, t, 'srvDownRead')
          return h('div', { role: 'alert' }, accCard({ kb: 'acc-state', mark: '!', name: words.failed, text: unreachable !== null ? unreachable.text : t('myaTryLater'), action: accButton('acc-retry', t('retry'), again, 'primary') }))
        }

        // ── « Your setup » (docs/dev/your-setup.md) ─────────────────────────────────────────────────────────────────
        // What lives on each computer of the person (teams, skills, lessons, workspaces, databases, automations): copied from one to another, or kept as a file. The section sits under
        // « Your data », which is what the account's server holds; its steps take the page's place, one at a time. The work is the host's (setup-host.mjs): this only asks, and says how far it is.
        const YS_GROUPS = ['teams', 'skills', 'lessons', 'workspaces', 'dbs', 'automations', 'settings']
        const ysSize = (bytes) => {
          const n = Number.isFinite(bytes) ? bytes : 0
          const [value, unit] = n >= 1e9 ? [n / 1e9, 'GB'] : n >= 1e6 ? [n / 1e6, 'MB'] : [Math.max(n > 0 ? 1 : 0, n / 1e3), 'KB']
          return (value >= 10 || unit === 'KB' ? String(Math.round(value)) : value.toFixed(1)).replace('.', lang() === 'fr' ? ',' : '.') + ' ' + t('ysUnit' + unit)
        }
        const ysTitle = (g) => t('ysG_' + g)
        const ysTotal = (groups, chosen) => YS_GROUPS.filter((g) => groups[g] !== undefined && (chosen === undefined || chosen.indexOf(g) >= 0)).reduce((n, g) => n + groups[g].size, 0)
        /** « 3 agent teams, 2 databases · 128 MB », or that there is nothing yet. */
        const ysAbout = (groups) => {
          const said = ['teams', 'dbs', 'automations', 'skills'].filter((g) => groups[g] !== undefined && groups[g].count > 0).slice(0, 2).map((g) => quotaCount(t, 'ysN_' + g, groups[g].count))
          return said.length === 0 ? t('ysNothing') : said.join(', ') + ' · ' + ysSize(ysTotal(groups))
        }
        const ysError = (code) => { const k = 'ysE_' + String(code); const said = t(k); return said === k || said === undefined ? t('ysE_failed') : said }
        const ysCall = (path, body) => callLocal('/setup' + path, body === undefined ? 'GET' : 'POST', body).then((r) => (r !== null && typeof r === 'object' ? r : { ok: false, error: 'failed' })).catch(() => ({ ok: false, error: 'offline' }))
        const ysPostTasks = (body) => fetch('/kybernos/tasks', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json()).catch(() => null)
        /** A message with a tone (`warn`, `bad`, nothing) and its actions. */
        const ysNote = (key, tone, title, text, ...actions) => h('div', { key, className: 'kbys-note' + (tone === '' ? '' : ' ' + tone), role: tone === 'bad' ? 'alert' : 'status', 'data-kb': key },
          h('b', null, title), text === null ? null : h('span', null, text), actions.length > 0 ? h('div', { className: 'kbl-actions' }, ...actions) : null)
        const ysHead = (title, text, onBack, steps, at) => h('div', { className: 'kbys-head' },
          onBack === null ? null : accButton('ys-back', '‹ ' + t('ysBack'), onBack, 'quiet'),
          steps === undefined ? null : h('ol', { className: 'kbys-steps', 'aria-label': t('ysSteps') }, steps.map((s, i) => h('li', { key: s, 'aria-current': i === at ? 'step' : undefined }, s))),
          h('h3', { className: 'kbl-subtitle', tabIndex: -1, 'data-kb': 'ys-title' }, title), text === null ? null : h('p', { className: 'kbl-subtext' }, text))
        const ysFoot = (title, text, ...actions) => h('div', { className: 'kbys-foot', 'data-kb': 'ys-foot' }, h('div', { className: 'kbl-rowtext' }, h('div', { className: 'kbl-rowtitle' }, title), text === null ? null : h('div', { className: 'kbl-rowdesc' }, text)), h('div', { className: 'kbl-rowctl' }, ...actions))
        const ysChoices = (groups, off, setOff, detail) => h('div', { 'data-kb': 'ys-groups' }, YS_GROUPS.filter((g) => groups[g] !== undefined).map((g) => h('label', { key: g, className: 'kbl-row kbys-pick', 'data-kb': 'ys-g-' + g },
          h('input', { type: 'checkbox', checked: off[g] !== true, onChange: () => setOff(Object.assign({}, off, { [g]: off[g] !== true })) }),
          h('div', { className: 'kbl-rowtext' },
            h('div', { className: 'kbl-rowtitle' }, ysTitle(g) + (g === 'settings' ? '' : ' · ' + groups[g].count)),
            h('div', { className: 'kbl-rowdesc' }, g === 'automations' || g === 'workspaces' || g === 'settings' || groups[g].names.length === 0 ? t('ysD_' + g) : groups[g].names.slice(0, 5).join(', ') + (groups[g].count > 5 && g !== 'lessons' ? '…' : ''))),
          detail === undefined ? h('span', { className: 'kbys-size' }, ysSize(groups[g].size)) : detail(g))))
        const ysFold = (key, title, ...kids) => h('details', { className: 'kbys-fold', 'data-kb': key }, h('summary', null, title), h('div', null, ...kids))
        const ysPlain = (key, title, text, control) => accRow(key, title, text, control === undefined ? null : control)
        /** What was found and stays, one line each, with why. */
        const ysLeft = (left) => (Array.isArray(left) ? left : []).map((l, i) => ysPlain('ys-left-' + i, l.name === 'instructions' ? t('ysInstructions') : (l.name || ysTitle(l.group)), quotaFill(t('ysW_' + l.why) || t('ysW_unreadable'), { n: l.count, where: l.where })))
        const ysNever = (cloud) => [
          ysPlain('ys-n-chats', t('ysNChats'), t('ysNChatsText')), ysPlain('ys-n-files', t('ysNFiles'), t('ysNFilesText')),
          cloud === true ? null : ysPlain('ys-n-vault', t('ysNVault'), t('ysNVaultText')), ysPlain('ys-n-keys', t('ysNKeys'), t('ysNKeysText')), cloud === true ? null : ysPlain('ys-n-local', t('ysNLocal'), t('ysNLocalText'))]

        /** One name everywhere for this computer: what it is called, or « this computer » when the phone shows it. */
        const ysName = (side) => (side !== null && side !== undefined && typeof side.name === 'string' && side.name !== '' ? side.name : t('ysThis'))

        /**
         * The section and its steps: `render(section | null, screen | null)`, because the steps take the whole page. `setup` is what the host said of this computer and the others.
         */
        const useSetup = () => {
          const [setup, setSetup] = React.useState(null)
          const [view, setView] = React.useState({ name: 'home' })
          const [off, setOff] = React.useState({})
          const [job, setJob] = React.useState(null)
          const [fail, setFail] = React.useState(null)
          const [busy, setBusy] = React.useState(false)
          const top = React.useRef(null)
          const alive = React.useRef(true)
          const fileRef = React.useRef(null)
          const load = React.useCallback(() => ysCall('').then((r) => { if (alive.current) { setSetup(r); if (r.ok === true && r.job !== null) setJob((was) => (was === null ? r.job : was)) } return r }), [])
          React.useEffect(() => { alive.current = true; void load(); return () => { alive.current = false } }, [load])
          // While a copy runs the host is asked every second; a page that was closed finds it again when it opens.
          const running = job !== null && job.state === 'running' ? job.id : null
          React.useEffect(() => {
            if (running === null) return undefined
            const timer = setInterval(() => {
              ysCall('/state?id=' + encodeURIComponent(running)).then((r) => {
                if (!alive.current || r.error === 'offline') return
                const next = r.ok === true ? r.job : { id: running, kind: 'copy', state: 'failed', error: 'interrupted', percent: 0 }
                setJob(next)
                if (next.state !== 'running') void load()
              })
            }, 1000)
            return () => clearInterval(timer)
          }, [running, load])
          const go = (name, more) => { setFail(null); setView(Object.assign({ name }, more)) }
          React.useEffect(() => { if (view.name === 'home') return; const el = top.current; if (el === null) return; if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' }); const title = el.querySelector('[data-kb="ys-title"]'); if (title !== null) title.focus({ preventScroll: true }) }, [view.name])
          const act = async (run) => { setBusy(true); setFail(null); try { return await run() } finally { if (alive.current) setBusy(false) } }

          const here = setup !== null && setup.ok === true ? setup.here : null
          const computers = setup !== null && setup.ok === true ? setup.computers : []
          const sideOf = (id) => (id === '' ? here : computers.find((c) => c.id === id) || null)
          const groupsAt = (id) => { const s = sideOf(id); return s === null || s === undefined ? null : (id === '' ? s.groups : (s.seen !== null ? s.seen.groups : null)) }
          const leftAt = (id) => { const s = sideOf(id); return s === null || s === undefined ? [] : (id === '' ? s.left : (s.seen !== null ? s.seen.left : [])) }
          const chosen = (groups) => YS_GROUPS.filter((g) => groups !== null && groups[g] !== undefined && off[g] !== true)
          const startJob = async (path, body, name) => {
            const r = await act(() => ysCall(path, body))
            if (r.ok !== true) { if (r.error === 'busy' && r.job) setJob(r.job); setFail(r.error); return false }
            setJob(r.job)
            go(name)
            return true
          }
          const begin = (from) => { setOff({}); const others = computers.filter((c) => c.id !== from && c.able); go('what', { from, to: from === '' ? (others.length > 0 ? others[0].id : null) : '', mode: 'copy' }) }
          const failure = () => (fail === null ? null : ysNote('ys-fail', 'bad', t('ysFailTitle'), ysError(fail)))
          const stateTag = (c) => accTag(t('ysState_' + c.state), c.state === 'awake')
          const upload = async (file) => {
            if (file === null || file === undefined) return
            await act(async () => {
              const r = await fetch(apiBase() + '/setup/upload', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/octet-stream' }, body: file }).then((x) => x.json()).catch(() => ({ ok: false, error: 'offline' }))
              if (r.ok !== true) { setFail(r.error); return }
              if (r.sealed === true) { go('unlock', { id: r.id, file: file.name }); return }
              await open({ id: r.id, file: file.name })
            })
          }
          const open = async (v, passphrase) => {
            const r = await ysCall('/open', { id: v.id, passphrase })
            if (r.ok !== true) { setFail(r.error); return }
            // A file from somebody else is switched off as a whole: each part is taken on purpose.
            setOff(r.mine === true ? {} : Object.fromEntries(YS_GROUPS.map((g) => [g, true])))
            go('inside', { id: v.id, file: v.file, inside: r })
          }

          const section = () => {
            if (setup === null) return accSection('acc-setup', t('ysTitle'), t('ysText'), h('p', { className: 'kbl-small', role: 'status' }, t('myaLoading')))
            if (setup.ok !== true) return accSection('acc-setup', t('ysTitle'), t('ysText'), accRow('ys-off', t('ysOff'), null, accButton('ys-again', t('retry'), () => { void load() })))
            const one = (key, name, tag, about, id, able) => accRow('ys-from-' + key, h(React.Fragment, null, name, ' ', tag), about, able === true ? accButton('ys-copy-' + key, t('ysCopyTo'), () => begin(id), undefined, { 'aria-label': quotaFill(t('ysCopyFrom'), { from: name }), disabled: running !== null }) : null)
            const cloudHere = here.cloud === true
            return accSection('acc-setup', t('ysTitle'), t('ysText'),
              running !== null ? accRow('ys-running', quotaFill(t(job.kind === 'undo' ? 'ysUndoing' : job.kind === 'look' ? 'ysLooking' : 'ysCopying'), { from: ysName(job.from), to: ysName(job.to) }), job.kind === 'copy' || job.kind === 'import' ? String(job.percent) + ' %' : null, accButton('ys-see', t('ysSee'), () => go('copy'))) : null,
              one('here', ysName(here), accTag(t('ysHere')), ysAbout(here.groups), '', cloudHere !== true && computers.length > 0),
              ...computers.map((c) => one(c.id, c.name, stateTag(c), c.able !== true ? t('ysE_update_needed') : (c.seen === null ? t('ysNotSeen') : ysAbout(c.seen.groups) + ' · ' + quotaFill(t('ysSeen'), { date: accDay(c.seen.at) || '' })), c.id, c.able)),
              typeof setup.error === 'string' && setup.connected === true ? accRow('ys-list-off', t('ysListOff'), null, accButton('ys-list-again', t('retry'), () => { void load() })) : null,
              cloudHere !== true && setup.connected === true && setup.error === undefined && computers.length === 0
                ? accRow('ys-none', t('ysNone'), t('ysNoneText'), inPhoneApp ? null : webButton('ys-new', t('ysNew'), 'computers', 'primary')) : null,
              inPhoneApp ? null : accRow('ys-file', t('ysFile'), t('ysFileText'),
                h(React.Fragment, null, accButton('ys-save', t('ysDownload'), () => { setOff({}); go('what', { from: '', to: null, mode: 'file' }) }), accButton('ys-import', t('ysImport'), () => go('import'), undefined, { disabled: running !== null }))),
              setup.last !== null && running === null ? accRow('ys-last', quotaFill(t(setup.last.kind === 'import' ? 'ysLastImport' : 'ysLast'), { from: ysName(setup.last.from), to: ysName(setup.last.to), date: accDay(setup.last.at) || '' }), null, accButton('ys-last-see', t('ysSee'), () => { setJob(setup.last); go('copy') }, 'quiet')) : null,
              failure())
          }

          const steps = view.mode === 'file' ? [t('ysS_what'), t('ysS_protect'), t('ysS_download')] : [t('ysS_what'), t('ysS_where'), t('ysS_copy')]
          const what = () => {
            const groups = groupsAt(view.from)
            const from = sideOf(view.from)
            const name = ysName(from)
            const sides = [here].concat(computers.filter((c) => c.able))
            const list = groups === null ? [] : chosen(groups)
            return h(React.Fragment, null,
              ysHead(t('ysWhat'), quotaFill(t('ysWhatText'), { from: name }), () => go('home'), steps, 0),
              view.mode === 'copy' && sides.length > 1 ? h('label', { className: 'kbys-from' }, t('ysFrom'), h('select', { className: 'kbl-input', value: view.from, 'data-kb': 'ys-from', onChange: (e) => begin(e.target.value) }, sides.map((s) => h('option', { key: s.id, value: s.id }, ysName(s) + (s.id === '' ? ', ' + t('ysHere').toLowerCase() : ''))))) : null,
              groups === null
                ? ysNote('ys-look', '', quotaFill(t('ysLookTitle'), { from: name }), from !== null && from.state !== 'awake' ? t('ysLookAsleep') : t('ysLookText'), accButton('ys-look-go', busy ? t('ysWait') : t('ysLook'), async () => { if (await startJob('/look', { computer: view.from }, 'what')) setView(view) }, 'primary', { disabled: busy || running !== null }))
                : YS_GROUPS.every((g) => groups[g] === undefined) ? ysNote('ys-empty', '', t('ysNothing'), t('ysNothingText')) : ysChoices(groups, off, setOff),
              job !== null && job.kind === 'look' && job.state === 'running' ? h('p', { className: 'kbl-small', role: 'status' }, quotaFill(t('ysLooking'), { from: name })) : null,
              job !== null && job.kind === 'look' && job.state === 'failed' && groups === null ? ysNote('ys-look-fail', 'bad', t('ysFailTitle'), ysError(job.error)) : null,
              h('p', { className: 'kbl-small' }, h('b', null, t('ysAlready')), ' ', t('ysAlreadyText')),
              groups === null ? null : ysFold('ys-stays', quotaFill(t('ysStays'), { from: name }), ...ysLeft(leftAt(view.from)), ...ysNever(view.from !== '')),
              failure(),
              groups === null ? null : ysFoot(ysSize(ysTotal(groups, list)), quotaFill(t('ysOfGroups'), { n: list.length, total: YS_GROUPS.filter((g) => groups[g] !== undefined).length }),
                accButton('ys-next', t('ysContinue'), () => go(view.mode === 'file' ? 'protect' : 'where', view.mode === 'file' ? { from: view.from, mode: 'file' } : { from: view.from, to: view.to, mode: 'copy' }), 'primary', { disabled: list.length === 0 })))
          }
          const where = () => {
            const groups = groupsAt(view.from)
            const list = chosen(groups)
            const need = ysTotal(groups, list)
            const sides = [here].concat(computers).filter((s) => s.id !== view.from)
            const to = view.to === null ? null : sideOf(view.to)
            const freeOf = (s) => (s.id === '' ? s.free : (s.seen !== null ? s.seen.free : null))
            const free = to === null || to === undefined ? null : freeOf(to)
            const tight = free !== null && free < need * 2
            const copy = () => startJob('/copy', { from: view.from, to: view.to, groups: list }, 'copy')
            return h(React.Fragment, null,
              ysHead(t('ysWhere'), t('ysWhereText'), () => go('what', { from: view.from, to: view.to, mode: 'copy' }), steps, 1),
              h('div', { role: 'radiogroup', 'aria-label': t('ysWhere') }, sides.map((s) => {
                const able = s.id === '' || s.able === true
                return h('label', { key: s.id, className: 'kbl-row kbys-pick' + (able ? '' : ' off'), 'data-kb': 'ys-to-' + (s.id === '' ? 'here' : s.id) },
                  h('input', { type: 'radio', name: 'ys-to', checked: view.to === s.id, disabled: !able, onChange: () => { setFail(null); setView(Object.assign({}, view, { to: s.id })) } }),
                  h('div', { className: 'kbl-rowtext' }, h('div', { className: 'kbl-rowtitle' }, ysName(s)),
                    h('div', { className: 'kbl-rowdesc' }, able !== true ? t('ysE_update_needed') : (s.id === '' ? ysAbout(s.groups) : (s.seen === null ? t('ysNotSeen') : ysAbout(s.seen.groups))) + (freeOf(s) !== null && freeOf(s) !== undefined ? ' · ' + quotaFill(t('ysFree'), { size: ysSize(freeOf(s)) }) : ''))),
                  s.id === '' ? accTag(t('ysHere')) : stateTag(s))
              }), accRow('ys-to-new', t('ysNewOne'), t('ysNewOneText'), webButton('ys-new', t('ysNew'), 'computers'))),
              to === null || to === undefined ? null : tight
                ? ysNote('ys-tight', 'warn', quotaFill(t('ysTight'), { to: ysName(to) }), quotaFill(t('ysTightText'), { need: ysSize(need * 2), free: ysSize(free) }), accButton('ys-less', t('ysLess'), () => go('what', { from: view.from, to: view.to, mode: 'copy' })))
                : ysNote('ys-safe', '', t('ysSafe'), quotaFill(t('ysSafeText'), { to: ysName(to) }) + (to.state === 'asleep' ? ' ' + t('ysWakes') : '')),
              failure(),
              ysFoot(to === null || to === undefined ? t('ysPickOne') : quotaFill(t('ysFromTo'), { from: ysName(sideOf(view.from)), to: ysName(to) }) + ' · ' + ysSize(need), t('ysKeepOn'),
                accButton('ys-copy-go', busy ? t('ysWait') : t('ysCopy'), () => { void copy() }, 'primary', { disabled: busy || tight || running !== null || to === null || to === undefined })))
          }
          const copying = () => {
            if (job === null) return section()
            const from = ysName(job.from)
            const to = ysName(job.to)
            if (job.state === 'done' && job.kind === 'undo') {
              const kept = Array.isArray(job.out && job.out.kept) ? job.out.kept : []
              return h(React.Fragment, null, ysHead(t('ysUndone'), kept.length === 0 ? quotaFill(t('ysUndoneText'), { to }) : t('ysUndoneKept'), null),
                ...kept.map((k, i) => ysPlain('ys-kept-' + i, k.name === 'instructions' ? t('ysInstructions') : (k.name || ysTitle(k.group)), ysTitle(k.group))),
                h('div', { className: 'kbl-actions' }, accButton('ys-done', t('ysDone'), () => { setJob(null); go('home') }, 'primary')))
            }
            if (job.state === 'done') return h(SetupDone, { job, computers, onHome: () => { setJob(null); go('home') }, onUndo: () => startJob('/undo', { id: job.id }, 'copy'), busy, note: failure() })
            if (job.state === 'failed') {
              const changed = job.kind === 'undo'
              return h(React.Fragment, null, ysHead(t(job.error === 'stopped' ? 'ysStopped' : 'ysFailTitle'), null, null),
                ysNote('ys-job-fail', job.error === 'stopped' ? '' : 'bad', ysError(job.error), job.error === 'stopped' || changed || ['not_answering', 'interrupted'].indexOf(job.error) >= 0 ? null : quotaFill(t('ysUnchanged'), { to })),
                h('div', { className: 'kbl-actions' }, accButton('ys-home', t('ysDone'), () => { setJob(null); go('home') }, 'primary')))
            }
            const order = ['pack', 'send', 'apply', 'check']
            const at = Math.max(0, order.indexOf(job.step === 'safety' ? 'apply' : job.step))
            const shown = job.kind === 'undo' ? [] : job.kind === 'import' ? ['apply', 'check'] : order
            return h(React.Fragment, null,
              ysHead(quotaFill(t(job.kind === 'undo' ? 'ysUndoing' : job.kind === 'import' ? 'ysImporting' : 'ysCopying'), { from, to }), t('ysKeepWorking'), null, job.kind === 'copy' ? [t('ysS_what'), t('ysS_where'), t('ysS_copy')] : undefined, 2),
              h('div', { className: 'kbys-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': job.percent, 'aria-label': t('ysS_copy') }, h('i', { style: { width: String(job.percent) + '%' } })),
              ...shown.map((s) => { const i = order.indexOf(s); return accRow('ys-step-' + s, quotaFill(t('ysP_' + s), { from, to }), null, h('span', { className: 'kbys-size' }, i < at ? t('ysStepDone') : i === at ? String(job.percent) + ' %' : ''), true) }),
              failure(),
              h('div', { className: 'kbl-actions' }, job.canStop === true ? accButton('ys-stop', t('ysStop'), () => { void act(() => ysCall('/stop', { id: job.id })).then((r) => { if (r.ok !== true) setFail(r.error) }) }, undefined, { disabled: busy }) : null, accButton('ys-hide', t('ysHide'), () => go('home'), 'quiet')))
          }
          const protect = () => h(SetupProtect, {
            size: ysTotal(groupsAt(''), chosen(groupsAt(''))), steps, busy, note: failure(), onBack: () => go('what', { from: '', to: null, mode: 'file' }),
            onSave: async (passphrase) => {
              const r = await act(() => ysCall('/save', passphrase === null ? { groups: chosen(groupsAt('')), unprotected: true } : { groups: chosen(groupsAt('')), passphrase }))
              if (r.ok !== true) { setFail(r.error); return }
              const a = document.createElement('a')
              a.href = apiBase() + '/setup/file?id=' + encodeURIComponent(r.id)
              a.download = r.name
              document.body.appendChild(a)
              a.click()
              a.remove()
              go('saved', { file: r, sealed: passphrase !== null })
            },
          })
          const saved = () => h(React.Fragment, null, ysHead(t('ysSaved'), view.file.name + ' · ' + ysSize(view.file.size), null),
            ysPlain('ys-use', t('ysUse'), t('ysUseText')), ysPlain('ys-out', t('ysNotIn'), t('ysNotInText')),
            view.file.left.length > 0 ? ysFold('ys-saved-left', t('ysLeftOut') + ' · ' + view.file.left.length, ...ysLeft(view.file.left)) : null,
            h('div', { className: 'kbl-actions' }, accButton('ys-done', t('ysDone'), () => go('home'), 'primary')))
          const importing = () => h(React.Fragment, null, ysHead(t('ysImportTitle'), t('ysImportText'), () => go('home')),
            h('div', { className: 'kbys-drop', 'data-kb': 'ys-drop', onDragOver: (e) => { e.preventDefault() }, onDrop: (e) => { e.preventDefault(); if (!busy) void upload(e.dataTransfer.files[0]) } },
              h('span', null, busy ? t('ysReading') : t('ysDrop')),
              h('input', { ref: fileRef, type: 'file', accept: '.kybernos', hidden: true, 'data-kb': 'ys-file-input', onChange: (e) => { const f = e.target.files[0]; e.target.value = ''; void upload(f) } }),
              accButton('ys-choose', t('ysChoose'), () => { if (fileRef.current !== null) fileRef.current.click() }, undefined, { disabled: busy })), failure())
          const unlock = () => h(SetupUnlock, { file: view.file, busy, error: fail, note: failure(), onBack: () => go('import'), onOpen: (p) => act(() => open(view, p)) })
          const inside = () => h(SetupInside, { view, off, setOff, busy, note: failure(), onBack: () => go('import'), onImport: () => { void startJob('/import', { id: view.id, groups: chosen(view.inside.groups) }, 'copy') } })
          const screens = { what, where, copy: copying, protect, saved, import: importing, unlock, inside }
          const screen = view.name === 'home' || here === null || screens[view.name] === undefined ? null : h('div', { ref: top, className: 'kbys', 'data-kb': 'ys-screen', 'data-screen': view.name }, screens[view.name]())
          return { section: section(), screen }
        }

        const SetupProtect = ({ size, steps, busy, note, onBack, onSave }) => {
          const [one, setOne] = React.useState('')
          const [two, setTwo] = React.useState('')
          const [bare, setBare] = React.useState(false)
          const short = Array.from(one).length < 12
          const said = one !== '' && short ? t('ysPassShort') : two !== '' && one !== two ? t('ysPassDiffer') : t('ysPassHint')
          const field = (key, label, value, set) => h('label', { className: 'kbys-field' }, label, h('input', { className: 'kbl-input', type: 'password', autoComplete: 'new-password', value, maxLength: 200, 'data-kb': key, 'aria-describedby': 'ys-pass-said', onChange: (e) => set(e.target.value) }))
          if (bare) return h(React.Fragment, null, ysHead(t('ysBare'), null, () => setBare(false)), ysNote('ys-bare', 'warn', t('ysBareTitle'), t('ysBareText'), accButton('ys-bare-no', t('ysBareNo'), () => setBare(false), 'primary'), accButton('ys-bare-yes', busy ? t('ysWait') : t('ysBareYes'), () => { void onSave(null) }, undefined, { disabled: busy })), note)
          return h('form', { onSubmit: (e) => { e.preventDefault(); if (!short && one === two && !busy) void onSave(one) } }, ysHead(t('ysProtect'), t('ysProtectText'), onBack, steps, 1),
            h('div', { className: 'kbys-two' }, field('ys-pass', t('ysPass'), one, setOne), field('ys-pass-again', t('ysPassAgain'), two, setTwo)),
            h('p', { id: 'ys-pass-said', className: 'kbl-small', role: 'status' }, said), note,
            ysFoot(ysSize(size), t('ysNoKey'), accButton('ys-no-pass', t('ysNoPass'), () => setBare(true), 'quiet'), h('button', { type: 'submit', className: 'kbl-btn primary', 'data-kb': 'ys-save-go', disabled: busy || short || one !== two }, busy ? t('ysWait') : t('ysDownload'))))
        }
        const SetupUnlock = ({ file, busy, note, onBack, onOpen }) => {
          const [one, setOne] = React.useState('')
          return h('form', { onSubmit: (e) => { e.preventDefault(); if (one !== '' && !busy) void onOpen(one) } }, ysHead(t('ysUnlock'), file, onBack),
            h('label', { className: 'kbys-field' }, t('ysPass'), h('input', { className: 'kbl-input', type: 'password', autoComplete: 'off', value: one, 'data-kb': 'ys-unlock', onChange: (e) => setOne(e.target.value) })), note,
            h('div', { className: 'kbl-actions' }, h('button', { type: 'submit', className: 'kbl-btn primary', 'data-kb': 'ys-unlock-go', disabled: busy || one === '' }, busy ? t('ysWait') : t('ysOpen'))))
        }
        const SetupInside = ({ view, off, setOff, busy, note, onBack, onImport }) => {
          const { inside } = view
          const [reading, setReading] = React.useState(null)
          const list = YS_GROUPS.filter((g) => inside.groups[g] !== undefined && off[g] !== true)
          const files = (g) => inside.read.filter((p) => (g === 'teams' ? p.startsWith('teams/') : g === 'skills' ? p.startsWith('skills/') : g === 'automations' ? p === 'data/automations.json' : g === 'workspaces' ? p === 'data/workspaces.json' : g === 'lessons' ? p.startsWith('lessons/') || p === 'data/instructions.md' : false))
          const read = async (g) => {
            if (reading !== null && reading.group === g) { setReading(null); return }
            setReading({ group: g, texts: null })
            const texts = []
            for (const path of files(g).slice(0, 30)) { const r = await ysCall('/read', { id: view.id, path }); texts.push({ path, text: r.ok === true ? (path.endsWith('.json') ? (() => { try { return JSON.stringify(JSON.parse(r.text), null, 2) } catch (e) { return r.text } })() : r.text) + (r.cut === true ? '\n…' : '') : t('ysE_failed') }) }
            setReading({ group: g, texts })
          }
          return h(React.Fragment, null, ysHead(t('ysInside'), quotaFill(t(inside.mine === true ? 'ysMadeMine' : 'ysMadeOther'), { date: accDay(inside.made, true) || '?', from: inside.from.name || '?' }), onBack),
            inside.mine === true ? ysNote('ys-inside-safe', '', t('ysSafe'), quotaFill(t('ysSafeText'), { to: t('ysThisLow') })) : ysNote('ys-inside-other', 'warn', t('ysOther'), t('ysOtherText')),
            ysChoices(inside.groups, off, setOff, (g) => (files(g).length > 0 ? accButton('ys-read-' + g, reading !== null && reading.group === g ? t('ysClose') : t('ysRead'), (e) => { e.preventDefault(); void read(g) }, 'quiet', { 'aria-expanded': reading !== null && reading.group === g }) : h('span', { className: 'kbys-size' }, ysSize(inside.groups[g].size)))),
            reading === null ? null : h('div', { className: 'kbys-read', 'data-kb': 'ys-reading', role: 'region', 'aria-label': ysTitle(reading.group) }, reading.texts === null ? t('ysReading') : reading.texts.map((x) => h('section', { key: x.path }, h('b', null, x.path.replace(/^data\//, '')), h('pre', null, x.text)))),
            note,
            ysFoot(quotaFill(t('ysOfGroups'), { n: list.length, total: YS_GROUPS.filter((g) => inside.groups[g] !== undefined).length }), t('ysPausedShort'), accButton('ys-import-go', busy ? t('ysWait') : t('ysImport'), onImport, 'primary', { disabled: busy || list.length === 0 })))
        }

        /** The end of a copy: what arrived, where each automation runs now, what to connect again, what stayed. */
        const SetupDone = ({ job, computers, onHome, onUndo, busy, note }) => {
          const [tasks, setTasks] = React.useState([])
          const [moving, setMoving] = React.useState(null)
          const [said, setSaid] = React.useState({})
          const [asking, setAsking] = React.useState(false)
          const out = job.out || {}
          const result = out.result || { added: {}, same: {}, renamed: [], left: [], safety: true }
          const from = ysName(job.from)
          const to = ysName(job.to)
          const target = computers.find((c) => c.id === job.to.id)
          // From this computer to a cloud computer, « where it runs » is the link the Automations page already keeps (its « Run on »): the copy there takes over, the one here pauses.
          const here = job.kind === 'copy' && job.from.cloud !== true && job.to.cloud === true && job.groups.indexOf('automations') >= 0
          const load = React.useCallback(() => (here ? ysPostTasks({ action: 'list' }).then((r) => {
            const list = r !== null && Array.isArray(r.tasks) ? r.tasks : []
            setTasks(list.filter((x) => x !== null && typeof x === 'object' && x.core === undefined && x.suggested !== true && x.team === undefined && x.schedule !== null && typeof x.schedule === 'object' && x.schedule.mode !== 'webhook'
              && (x.cloud !== null && typeof x.cloud === 'object' ? x.cloud.computerId === job.to.id : x.active !== false)))
          }) : Promise.resolve()), [here, job.to.id])
          React.useEffect(() => { void load() }, [load])
          const publish = (ops) => callLocal('/computers/publish', 'POST', { computerId: job.to.id, ops }).then((r) => (r !== null && typeof r === 'object' ? r : { ok: false, error: 'failed' })).catch(() => ({ ok: false, error: 'offline' }))
          const link = (id, cloud) => ysPostTasks({ action: 'cloud-link', id, cloud }).then((r) => (r !== null && r.ok === true ? null : (r !== null && r.error === 'approval required' ? 'approval' : 'refused')))
          const runThere = async (x) => {
            // Paused here first: whatever fails after that brings it back, never two of them running.
            const no = await link(x.id, { computerId: job.to.id, name: to })
            if (no !== null) return no
            const task = { name: x.name, prompt: x.prompt, schedule: x.schedule, active: true, approvals: x.approvals }
            if (Array.isArray(x.needs) && x.needs.length > 0) task.needs = x.needs
            if (typeof x.agentTeam === 'string' && x.agentTeam !== '') task.team = x.agentTeam
            if (Number.isInteger(x.maxMinutes) && x.maxMinutes > 0) task.maxMinutes = x.maxMinutes
            const r = await publish([{ op: 'put', ref: x.id, task }])
            if (r.ok === true) return null
            await link(x.id, null)
            return r.error || 'refused'
          }
          const bringBack = async (x) => { const r = await publish([{ op: 'delete', ref: x.id }]); if (r.ok !== true && r.error !== 'no_computer') return r.error || 'refused'; return link(x.id, null) }
          const move = async (list, run) => {
            const errors = {}
            for (const x of list) { setMoving(x.id); const e = await run(x); if (e !== null) errors[x.id] = e }
            setMoving(null)
            setSaid(errors)
            await load()
          }
          const there = (x) => x.cloud !== null && typeof x.cloud === 'object'
          const canAsk = target === undefined || target.asks === true
          // Not through its certification gate yet: it does not run here, so it cannot be handed over either (the host's `cloud-link` refuses it).
          const unapproved = (x) => x.gate !== null && typeof x.gate === 'object' && x.gate.status !== 'approved' && x.gate.status !== 'activated'
          const canGo = (x) => !unapproved(x) && (x.approvals === 'auto' || canAsk)
          const waiting = tasks.filter((x) => !there(x) && canGo(x))
          const parts = YS_GROUPS.filter((g) => g !== 'settings' && result.added[g] > 0).map((g) => quotaCount(t, 'ysN_' + g, result.added[g]))
          const same = YS_GROUPS.reduce((n, g) => n + (result.same[g] || 0), 0)
          const left = (out.left || []).concat(result.left || [])
          const automationsArrived = (result.added.automations || 0) > 0
          return h(React.Fragment, null,
            ysHead(job.kind === 'import' ? t('ysImported') : quotaFill(t('ysCopied'), { from, to }), (parts.length > 0 ? parts.join(', ') + '.' : t('ysAllThere')) + (parts.length > 0 && same > 0 ? ' ' + quotaFill(t('ysSame'), { n: same }) : ''), null),
            result.safety === false ? ysNote('ys-no-safety', 'warn', t('ysNoSafety'), t('ysNoSafetyText')) : null,
            asking
              ? ysNote('ys-undo-ask', 'warn', t('ysUndoAsk'), quotaFill(t('ysUndoAskText'), { to }) + (tasks.some(there) ? ' ' + t('ysUndoFirst') : ''), accButton('ys-undo-yes', busy ? t('ysWait') : t('ysUndoYes'), async () => { await move(tasks.filter(there), bringBack); void onUndo() }, 'danger', { disabled: busy || moving !== null }), accButton('ys-undo-no', t('ysUndoNo'), () => setAsking(false), 'quiet'))
              : h('div', { className: 'kbl-actions' }, accButton('ys-done', t('ysDone'), onHome, 'primary'), Object.values(result.added).every((n) => n === 0) ? null : accButton('ys-undo', t('ysUndo'), () => setAsking(true))),
            note,
            result.renamed.length === 0 ? null : accSection('ys-renamed', t('ysBoth'), t('ysBothText'), ...result.renamed.map((x, i) => ysPlain('ys-renamed-' + i, x.to, ysTitle(x.group)))),
            here && tasks.length > 0
              ? accSection('ys-autos', t('ysAutos'), t('ysAutosText'),
                ...tasks.map((x) => accRow('ys-auto-' + x.id, x.name, said[x.id] !== undefined ? t(said[x.id] === 'approval' ? 'ysAutoApprove' : 'ysAutoFail') : quotaFill(t(there(x) ? 'ysAutoThere' : unapproved(x) ? 'ysAutoApprove' : canGo(x) ? 'ysAutoHere' : 'ysAutoAsk'), { from, to }),
                  there(x) ? accButton('ys-back-' + x.id, t('ysBring'), () => { void move([x], bringBack) }, undefined, { disabled: moving !== null })
                    : canGo(x) ? accButton('ys-run-' + x.id, moving === x.id ? t('ysWait') : quotaFill(t('ysRunOn'), { to }), () => { void move([x], runThere) }, undefined, { disabled: moving !== null }) : null)),
                waiting.length > 1 ? h('div', { className: 'kbl-actions' }, accButton('ys-run-all', quotaFill(t('ysRunAll'), { n: waiting.length, to }), () => { void move(waiting, runThere) }, undefined, { disabled: moving !== null })) : null)
              : automationsArrived ? ysNote('ys-paused', '', t('ysPaused'), quotaFill(t(job.kind === 'import' ? 'ysPausedImport' : 'ysPausedText'), { from, to })) : null,
            accSection('ys-again', t('ysConnect'), t('ysConnectText'), ysPlain('ys-again-keys', t('ysNKeys'), quotaFill(t('ysConnectKeys'), { to }))),
            job.kind === 'import' && left.length === 0 ? null : ysFold('ys-done-left', job.kind === 'import' ? t('ysLeftOut') : quotaFill(t('ysStays'), { from }), ...ysLeft(left), ...(job.kind === 'import' ? [] : ysNever(job.from.cloud === true))))
        }

        const MyAccountSettings = () => {
          const [data, again] = useAccountRead('/account')
          const ky = useKyLocal()
          const [askChats, setAskChats] = React.useState(false)
          const own = useSetup()
          // Where the server publishes its terms and its privacy policy (public; a server of one's own may publish neither).
          const [legal] = useAccountRead('/legal')
          const page = (...kids) => accPage('acc-page', pageHead({ id: 'kybernos-cloud', page: 'my-account', lead: t('myaLead'), title: t('myaNav') }), t('myaLead'), ...kids)
          const waiting = accStateCard(data, again, { loading: t('myaLoading'), signedOut: t('myaSignedOut'), failed: t('myaFailed') })
          if (own.screen !== null) return page(own.screen)
          // Signed out, this computer's own setup can still be kept as a file.
          if (waiting !== null) return data !== null && data.connected === false ? page(waiting, own.section) : page(waiting)
          const profile = data.profile
          const plan = data.plan
          const devices = data.devices
          const label = plan !== null && plan.key === 'free' ? t('paFree') : (plan !== null && typeof plan.label === 'string' ? plan.label : null)
          const free = plan !== null && (plan.key === 'free' || plan.key === 'none')
          const planText = () => {
            if (plan === null) return t('myaPlanUnknown')
            const name = label !== null ? label : (plan.key === 'none' ? t('planNone') : t('none'))
            const use = plan.usage
            if (use === null) return name + '.'
            if (use.lifted === true) return name + '. ' + (use.empty === true ? t('myaOnCredit') : quotaFill(t('myaUsedOnCredit'), { window: quotaWindowLabel(use.window_seconds, t) }))
            if (use.empty === true) return name + '. ' + t('myaNoAllowance')
            if (use.exhausted === true) return name + '. ' + t('myaUsedUp')
            // A host that does not say how long the window is (started before this page) is told as what is used.
            return name + '. ' + (Number.isFinite(use.window_seconds)
              ? quotaFill(t('myaLeft'), { n: 100 - use.used_percent, window: quotaWindowLabel(use.window_seconds, t) })
              : quotaFill(t('myaUsed'), { n: use.used_percent }))
          }
          const kyCount = ky.models !== null && typeof ky.models.count === 'number' ? ky.models.count : 0
          const kyWhen = ky.models !== null ? fmtDate(ky.models.imported_at) : null
          const password = profile.has_password
          const mfa = profile.mfa
          // The server calls a browser it cannot name « Browser ».
          const deviceName = (d) => (d.kind === 'browser' && (d.label === null || d.label === 'Browser') ? t('myaBrowser') : (d.label !== null ? d.label : t('myaDevice')))
          // « Kybernos app · signed in 26 Nov »: what it runs (a browser is said by its name), since when, and when it was last used (not said of this one).
          const deviceText = (d) => {
            const made = accDay(d.created_at)
            const said = [d.kind === 'browser' ? null : (d.client === 'dsh' ? t('myaClientApp') : d.client),
              made !== null ? quotaFill(t('myaSignedOn'), { date: made }) : null,
              d.current === true ? null : accLastUsed(d.last_used_at)]
              .filter((part) => typeof part === 'string' && part !== '').join(' · ')
            return said === '' ? null : said.charAt(0).toUpperCase() + said.slice(1)
          }
          const more = devices === null ? 0 : devices.total - devices.list.length
          const documents = [['terms', t('myaTerms')], ['privacy', t('myaPrivacy')]]
            .filter(([k]) => legal !== null && legal.ok === true && legal[k] !== null && typeof legal[k] === 'object' && typeof legal[k].url === 'string')

          return page(
            accCard({
              kb: 'acc-identity',
              mark: initiales(profile.name, profile.email),
              name: profile.name !== null ? profile.name : profile.email.split('@')[0],
              text: profile.email,
              tags: [label === null ? null : accTag(label), accTag(t('myaSignedIn'), true)].filter((tag) => tag !== null),
              action: webButton('acc-edit', t('myaEdit'), 'overview', 'quiet'),
            }),

            h('div', { className: 'kbl-sec' },
              // Inside the phone app nothing leads to a payment (store rules): the plan is said, and where it is managed.
              accRow('acc-plan', t('myaPlan'),
                inPhoneApp ? h(React.Fragment, null, planText(), h('br', null), t('myaPlanWeb')) : planText(),
                inPhoneApp ? null : webButton('acc-plan-open', free ? t('menuPlanCta') : t('myaManage'), 'plan', free ? 'primary' : undefined, plan === null ? undefined : plan.workspace_id)),
              // What an older server does not say (`null`) is not stated.
              accRow('acc-password', t('myaPassword'),
                password === true ? t('myaPwSet') : (password === false ? t('myaPwNone') : null),
                webButton('acc-password-open', password === true ? t('myaPwChange') : (password === false ? t('myaPwSetAction') : t('myaManage')), 'security')),
              accRow('acc-mfa', t('myaMfa'),
                mfa === true ? t('myaMfaOn') : (mfa === false ? (password === false ? t('myaMfaNeedsPassword') : t('myaMfaOff')) : null),
                mfa === false && password === false ? null : webButton('acc-mfa-open', mfa === false ? t('myaTurnOn') : t('myaManage'), 'security')),
              // The models the plan brings (they used to be on Settings › Kybernos): the list keeps itself up to date; Re-import reads the catalogue again by hand.
              accRow('acc-models', t('kyModelsTitle'),
                h(React.Fragment, null,
                  kyCount > 0
                    ? quotaCount(t, 'kyModelsCount', kyCount, { plan: (ky.models !== null && ky.models.plan) || t('none') }) + (kyWhen !== null ? ' · ' + quotaFill(t('kyLastOn'), { date: kyWhen }) : '')
                    : t('kyModelsNone'),
                  h('br', null), ky.fail.models === true ? t('kyModelsFail') : (kyCount > 0 && ky.models.settings !== true ? t('kyModelsWarn') : t('kyModelsAuto'))),
                accButton('ky-models-run', ky.busy === 'models' ? t('kyImporting') : (kyCount > 0 ? t('kyReimport') : t('kyImport')), () => { void ky.run('models', '/models/sync') }, undefined, { disabled: ky.conn !== 'in' || ky.busy !== '' }))),

            // The list of the browsers and apps signed in is a web-account matter, not the app's: off this page (the « Manage » of the account page on the web has it). `window.__KB_ACCOUNT_DEVICES__ = true` brings it back.
            window.__KB_ACCOUNT_DEVICES__ !== true ? null : accSection('acc-devices', t('myaDevices'), t('myaDevicesHint'),
              devices === null
                ? accRow('acc-devices-unknown', t('myaDevicesUnknown'), null, webButton('acc-devices-open', t('myaManage'), 'devices'))
                : devices.list.map((d, i) => accRow('acc-device-' + i, deviceName(d), deviceText(d),
                  d.current === true ? accTag(t('myaThisDevice'), true) : webButton('acc-device-open-' + i, t('myaManage'), 'devices'), d.current === true)),
              more > 0 ? accRow('acc-devices-more', quotaFill(t('myaMoreDevices'), { n: more }), null, webButton('acc-devices-all', t('myaManage'), 'devices')) : null),

            accSection('acc-data', t('myaData'), t('myaDataHint'),
              accRow('acc-export', t('myaExport'), t('myaExportText'), webButton('acc-export-open', t('myaExportAction'), 'data')),
              accRow('acc-delete', t('myaDelete'), t('myaDeleteText'), webButton('acc-delete-open', t('myaDeleteAction'), 'data', 'danger')),
              // The chat directory (titles and dates, never what is said) sent to the web app's list: nothing leaves until the person says yes to THAT.
              accRow('ky-chats', t('kyChatsTitle'),
                h(React.Fragment, null, t('kyChatsNote'),
                  ky.lastPush !== null && ky.lastPush.ok === true
                    ? h(React.Fragment, null, h('br', null), t('kyChatsLast') + ' · ' + String(ky.lastPush.pushed === undefined ? 0 : ky.lastPush.pushed) + (fmtDate(ky.lastPush.at) !== null ? ' · ' + fmtDate(ky.lastPush.at) : ''))
                    : null,
                  ky.fail.chats === true || (ky.lastPush !== null && ky.lastPush.ok === false) ? h(React.Fragment, null, h('br', null), t('kyChatsFail')) : null),
                askChats === true && ky.busy !== 'chats'
                  ? h('div', { className: 'kbl-actions', 'data-kb': 'ky-chats-confirm', role: 'group', 'aria-label': t('kyChatsAsk') },
                    accButton('ky-chats-yes', t('kyChatsYes'), () => { setAskChats(false); void ky.run('chats', '/chats/push') }, 'primary', { disabled: ky.conn !== 'in' || ky.busy !== '' }),
                    accButton('ky-chats-no', t('kyChatsNo'), () => setAskChats(false), 'quiet'))
                  : accButton('ky-chats-run', ky.busy === 'chats' ? t('kyChatsSending') : t('kyChatsSend'), () => setAskChats(true), undefined, { disabled: ky.conn !== 'in' || ky.busy !== '' }))),

            own.section,

            accSmall('acc-note', t('myaWebNote')),
            // The documents the server publishes; where it publishes none, the web page that says who to ask.
            legal === null ? null : accSmall('acc-legal', documents.length > 0
              ? documents.map(([k, words], i) => h(React.Fragment, { key: k }, i > 0 ? ' · ' : null,
                h('a', { className: 'kbl-link', href: legal[k].url, target: '_blank', rel: 'noopener noreferrer', 'data-kb': 'acc-' + k }, words, h('span', { 'aria-hidden': 'true' }, ' ↗'))))
              : h('button', { type: 'button', className: 'kbl-link', 'data-kb': 'acc-support', 'data-web': 'support', title: t('myaWebHint'), onClick: () => openOnWeb('support') }, t('myaSupport'), h('span', { 'aria-hidden': 'true' }, ' ↗'))))
        }

        /** The page's own sentence for each refusal of a code, no more specific than the server's (`invalid_code` stays one sentence). */
        const redeemWhy = (code) => {
          if (code === 'invalid_code') return t('rfpErrInvalid')
          if (code === 'email_not_accepted') return t('rfpErrEmail')
          if (code === 'email_not_verified') return t('rfpErrVerify')
          if (code === 'not_new') return t('rfpErrNotNew')
          if (code === 'already_referred') return t('rfpErrAlready')
          if (code === 'no_offer') return t('rfpErrNoOffer')
          if (code === 'offer_exhausted') return t('rfpErrExhausted')
          if (code === 'daily_limit') return t('rfpErrDaily')
          if (code === 'cap_reached') return t('rfpErrCap')
          if (code === 'same_network') return t('rfpErrNetwork')
          if (code === 'rate_limited') return t('rfpErrRate')
          if (code === 'busy') return t('rfpErrBusy')
          if (code === 'browser') return t('rfpErrBrowser')
          return t('rfpErrUnknown')
        }
        // The same promises as the web app's card (server ADR 0010 § 5): « may », never a sure gain; the box only when the server says this account may use a code;
        // « copied » only when the browser said so; when there is nothing to offer it is said in words.
        const ReferralSettings = () => {
          const [data, again] = useAccountRead('/account/referral')
          const [typed, setTyped] = React.useState('')
          const [sending, setSending] = React.useState(false)
          // What came of the last code: `{ text, top, done, browser }`. `top`: it changes what the page offers, so it is said where the box was, outside the form.
          const [answer, setAnswer] = React.useState(null)
          // An answer settled things for this account (a code was used, or never may be): the box is not offered again, whatever a card read afterwards says.
          const [closed, setClosed] = React.useState(false)
          const codeRef = React.useRef(null)
          const linkRef = React.useRef(null)
          const [mode, setMode] = React.useState('web')
          const [mailTo, setMailTo] = React.useState('')
          const [mailSaid, setMailSaid] = React.useState('')
          const copy = (text, shown, done) => {
            const failed = () => {
              try { const range = document.createRange(); range.selectNodeContents(shown.current); const picked = window.getSelection(); picked.removeAllRanges(); picked.addRange(range) } catch (e) { /* nothing to select */ }
              pageToast(t('rfpCopyFailed'))
            }
            try { navigator.clipboard.writeText(text).then(() => pageToast(done), failed) } catch (e) { failed() }
          }
          // The system refused to open its share sheet: the link is copied instead, and it is said (R21-PLG-04). `AbortError` is the person closing the sheet.
          const share = (url) => {
            const refused = (e) => { if (e === null || e === undefined || e.name !== 'AbortError') copy(url, linkRef, t('rfpCopiedLink')) }
            try { navigator.share({ title: 'Kybernos', text: t('rfpShareText'), url }).catch(refused) } catch (e) { refused(e) }
          }
          const use = () => {
            if (sending === true) return
            const code = typed.trim()
            if (code === '') { setAnswer({ top: false, text: t('rfpHaveEmpty') }); return }
            setSending(true)
            setAnswer({ top: false, text: t('rfpUsing') })
            callLocal('/account/redeem', 'POST', { code }).then((r) => {
              setSending(false)
              if (r.ok === true) {
                // The amount and the end are the server's, as it answered; an end it did not give is not guessed.
                const until = accDay(r.valid_until, true)
                const end = until !== null ? ' ' + quotaFill(t('rfpOkUntil'), { date: until }) : (r.valid_until === null ? ' ' + t('rfpForever') : '')
                setAnswer({ top: true, done: true, text: quotaFill(t('rfpOk'), { amount: accMoney(r.reward_usd) }) + end })
                setTyped(''); setClosed(true); again()
                return
              }
              if (r.connected === false) { setAnswer(null); again(); return }
              const error = typeof r.error === 'string' ? r.error : ''
              const settled = error === 'already_referred' || error === 'not_new' || error === 'email_not_accepted'
              // An offer that is gone or full changes what the card says: it is read again, so that one screen never says both.
              const stale = error === 'no_offer' || error === 'offer_exhausted'
              if (settled) setClosed(true)
              if (settled || stale) again()
              setAnswer({ top: settled || stale, text: redeemWhy(error), browser: error === 'browser' })
            }).catch(() => { setSending(false); setAnswer({ top: false, text: t('rfpErrUnknown') }) })
          }

          const page = (...kids) => accPage('rfp-page', pageHead({ id: 'kybernos-cloud', page: 'referral', lead: t('rfpLead'), title: t('rfpNav') }), t('rfpLead'), ...kids)
          const top = answer !== null && answer.top === true
          // Always there, so that what appears in it is announced.
          const outcome = h('div', { className: 'kbl-said', role: 'status', 'data-kb': 'rfp-answer' },
            !top ? null : (answer.done === true
              ? accCard({ kb: 'rfp-done', mark: '✓', name: t('rfpOkTitle'), text: answer.text })
              : accSmall('rfp-refused', answer.text)))
          if (data !== null && data.ok !== true && data.error === 'browser') {
            return page(accCard({ kb: 'rfp-on-web', mark: h(GiftMenuIcon, { size: 20 }), name: t('rfpOnWebTitle'), text: t('rfpOnWeb'), action: webButton('rfp-web', t('rfpOpenWeb'), 'referral', 'primary') }))
          }
          const waiting = accStateCard(data, again, { loading: t('rfpLoading'), signedOut: t('rfpSignedOut'), failed: t('rfpFailed') })
          if (waiting !== null) return page(waiting, outcome)
          const card = data.card
          const gift = () => h(GiftMenuIcon, { size: 20 })
          // Nothing to say to this person: no offer can be used, nobody used the code, no code was used.
          if (card.offer === null && card.redeemed === 0 && card.referred !== true) {
            return page(accCard({ kb: 'rfp-quiet', mark: gift(), name: t('rfpOffTitle'), text: t('rfpNone') }), outcome)
          }
          const running = card.offer !== null && card.people_left !== 0
          const offerCard = () => {
            if (!running) {
              return accCard(card.offer !== null
                ? { kb: 'rfp-offer', state: 'capped', mark: gift(), name: t('rfpCapped'), text: t('rfpCapZero') }
                : { kb: 'rfp-offer', state: 'none', mark: gift(), name: t('rfpOffTitle'), text: t('rfpCapped') })
            }
            const valid = card.offer.valid_days === null ? t('rfpForever') : quotaCount(t, 'rfpValid', card.offer.valid_days, { days: card.offer.valid_days })
            const ends = accDay(card.offer.ends_at, true)
            const left = card.people_left
            return accCard({
              kb: 'rfp-offer', state: 'offer', mark: gift(),
              name: quotaFill(t('rfpOffer'), { amount: accMoney(card.offer.amount_usd) }),
              text: ends === null ? valid : valid + ' ' + quotaFill(t('rfpEnds'), { date: ends }),
              tags: [accTag(t('rfpRunning'), true), left === null ? null : accTag(quotaCount(t, 'rfpCap', left), false, 'rfp-capacity')].filter((tag) => tag !== null),
            })
          }
          const hidden = card.redeemed - card.people.length
          const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
          // Batch 5 item 5 (owner, 2026-12-08): the page as an invitation. The amounts are the server's offer, never written here; with no offer the
          // headline promises nothing. Share links open the service's own share page in the browser; e-mail opens the person's mail app (nothing is sent from here).
          const amount = running ? accMoney(card.offer.amount_usd) : null
          const link = card.share_url
          const text = t('rfpShareText')
          const enc = (v) => encodeURIComponent(v)
          const services = [
            ['whatsapp', 'WhatsApp', 'https://wa.me/?text=' + enc(text + ' ' + link)],
            ['x', 'X', 'https://twitter.com/intent/tweet?text=' + enc(text) + '&url=' + enc(link)],
            ['linkedin', 'LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + enc(link)],
            ['facebook', 'Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + enc(link)],
            ['email', 'E-mail', 'mailto:?subject=' + enc(t('rfpMailSubject')) + '&body=' + enc(text + ' ' + link)],
          ]
          const qrPath = (q) => {
            if (q === null || q === undefined || !Array.isArray(q.modules)) return null
            let d = ''
            for (let y = 0; y < q.size; y += 1) { const row = q.modules[y]; for (let x = 0; x < q.size; x += 1) if (row.charCodeAt(x) === 49) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z' }
            return h('svg', { className: 'rfp-qr', viewBox: '0 0 ' + (q.size + 8) + ' ' + (q.size + 8), role: 'img', 'aria-label': t('rfpScan'), 'data-kb': 'rfp-qr', shapeRendering: 'crispEdges' },
              h('rect', { width: q.size + 8, height: q.size + 8, fill: '#fff' }), h('path', { d, fill: '#000' }))
          }
          const sendMail = (e) => {
            e.preventDefault()
            const to = mailTo.trim()
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { setMailSaid(t('rfpMailBad')); return }
            setMailSaid(t('rfpMailNote'))
            try { window.open('mailto:' + enc(to) + '?subject=' + enc(t('rfpMailSubject')) + '&body=' + enc(text + ' ' + link), '_self') } catch (er) { /* no mail app: the note says what would have happened */ }
          }
          return page(
            h('section', { className: 'rfp-hero', 'data-kb': 'rfp-hero' },
              h('div', { className: 'rfp-hero-mark' }, h(GiftMenuIcon, { size: 30 })),
              h('h2', { className: 'rfp-hero-h' }, amount !== null ? quotaFill(t('rfpHeroOn'), { amount }) : t('rfpHeroOff')),
              amount !== null ? h('div', { className: 'rfp-both', 'data-kb': 'rfp-both' },
                h('div', { className: 'rfp-side' }, h('b', null, t('rfpYouGet')), h('span', null, quotaFill(t('rfpYouGetText'), { amount }))),
                h('div', { className: 'rfp-side' }, h('b', null, t('rfpTheyGet')), h('span', null, quotaFill(t('rfpTheyGetText'), { amount })))) : null,
              h('div', { className: 'rfp-cta' },
                h('button', { type: 'button', className: 'kbl-btn primary rfp-big', 'data-kb': 'rfp-copy-invite', onClick: () => copy(link, linkRef, t('rfpCopiedLink')) }, t('rfpCopyInvite')),
                canShare ? accButton('rfp-share', t('rfpShare'), () => share(link)) : null),
              h('div', { className: 'rfp-mode', role: 'tablist', 'data-kb': 'rfp-mode' },
                h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'web' ? 'true' : 'false', 'data-kb': 'rfp-mode-web', onClick: () => setMode('web') }, t('rfpShareWeb')),
                h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'mobile' ? 'true' : 'false', 'data-kb': 'rfp-mode-mobile', onClick: () => setMode('mobile') }, t('rfpShareMobile'))),
              mode === 'web'
                ? h('div', { className: 'rfp-services', 'data-kb': 'rfp-services' }, services.map(([id, name, href]) => h('a', { key: id, className: 'rfp-svc', 'data-kb': 'rfp-svc-' + id, href, target: id === 'email' ? '_self' : '_blank', rel: 'noopener noreferrer', title: quotaFill(t('rfpShareOn'), { where: name }) }, h('span', { className: 'rfp-svc-dot', 'data-svc': id }, name.slice(0, 1)), name)))
                : h('div', { className: 'rfp-mobile', 'data-kb': 'rfp-mobile' }, qrPath(data.qr), h('p', { className: 'kbl-subtext' }, t('rfpScan')))),

            offerCard(),

            h('div', { className: 'kbl-sec' },
              accRow('rfp-code-row', t('rfpCode'), h('code', { ref: codeRef, className: 'kbl-code', 'data-kb': 'rfp-code' }, card.code),
                accButton('rfp-copy-code', t('rfpCopy'), () => copy(card.code, codeRef, t('rfpCopiedCode')))),
              accRow('rfp-link-row', t('rfpLink'), h('span', { ref: linkRef, 'data-kb': 'rfp-link' }, link),
                accButton('rfp-copy-link', t('rfpCopyLink'), () => copy(link, linkRef, t('rfpCopiedLink'))))),

            h('form', { className: 'kbl-sec', 'data-kb': 'rfp-mail', onSubmit: sendMail },
              h('h3', { className: 'kbl-subtitle' }, t('rfpMailTitle')),
              h('div', { className: 'kbl-redeem' },
                h('input', { className: 'kbl-input', type: 'email', 'aria-label': t('rfpMailLabel'), placeholder: t('rfpMailLabel'), value: mailTo, autoComplete: 'off', 'data-kb': 'rfp-mail-field', onChange: (e) => { setMailTo(e.target.value); setMailSaid('') } }),
                h('button', { type: 'submit', className: 'kbl-btn', 'data-kb': 'rfp-mail-go' }, t('rfpMailDo'))),
              h('p', { className: 'kbl-said', role: 'status', 'data-kb': 'rfp-mail-said' }, mailSaid)),

            accSection('rfp-brought', t('rfpHistory'),
              card.redeemed === 0 ? t('rfpNobody') : quotaCount(t, 'rfpUsed', card.redeemed, { amount: accMoney(card.earned_usd) }),
              card.people.map((q, i) => accRow('rfp-person-' + i, q.who !== null ? q.who : t('rfpGone'),
                accDay(q.at) !== null ? quotaFill(t('rfpUsedOn'), { date: accDay(q.at) }) : null,
                h('span', { className: 'kbl-rowtitle' }, accMoney(q.reward_usd)), true)),
              hidden > 0 && card.people.length > 0 ? accRow('rfp-people-more', quotaFill(t('rfpMore'), { n: hidden }), null, null) : null),

            card.referred === true ? (top ? null : accSmall('rfp-referred', t('rfpReferred')))
              : (card.can_redeem !== true || closed === true ? null : h('form', { className: 'kbl-sec', 'data-kb': 'rfp-have', onSubmit: (e) => { e.preventDefault(); use() } },
                h('h3', { className: 'kbl-subtitle' }, t('rfpHaveTitle')),
                h('p', { className: 'kbl-subtext' }, t('rfpHaveText')),
                h('div', { className: 'kbl-redeem' },
                  h('input', { className: 'kbl-input', 'aria-label': t('rfpHaveLabel'), placeholder: t('rfpHaveLabel'), value: typed, maxLength: 32, autoComplete: 'off', autoCapitalize: 'characters', spellCheck: false, 'data-kb': 'rfp-field', onChange: (e) => setTyped(e.target.value) }),
                  h('button', { type: 'submit', className: 'kbl-btn', disabled: sending, 'data-kb': 'rfp-use' }, t('rfpHaveDo'))),
                h('p', { className: 'kbl-said', role: 'status', 'data-kb': 'rfp-said' }, answer !== null && !top ? answer.text : ''),
                answer !== null && answer.browser === true ? h('div', { className: 'kbl-redeem' }, webButton('rfp-web', t('rfpOpenWeb'), 'referral')) : null)),

            outcome,
            running ? accSmall('rfp-limits', t('rfpLimits')) : null)
        }
        ctx.effect(() => slots.inject('settings.section', () => slots.register(
          { name: 'settings.section', id: 'kybernos-my-account', order: 12, label: () => t('myaNav') }, MyAccountSettings)),
        'kybernos-cloud: Settings, My account')
        ctx.effect(() => slots.inject('settings.section', () => slots.register(
          { name: 'settings.section', id: 'kybernos-referral', order: 13, label: () => t('rfpNav') }, ReferralSettings)),
        'kybernos-cloud: Settings, Referral')
      },
    }
  },
}))
