// kybernos-kyber — browser half.
//
// Kaby, the person's own assistant: one conversation (the thread every door shares), the doors it answers from (Telegram now, WhatsApp
// and WeChat later) and the computer it works on. Two places show it: a page (the menu row opens it) with the chat and a collapsible
// « Channels » strip, and a tab of the right-hand panel with the same panel. The server's routes are reached through the
// kybernos-cloud bundle (`/kybernos-cloud/kyber`, `/telegram/pairing`, `/kyby`, ...), which adds the account's token.
//
// A device cannot connect a chat by itself: the person scans a QR code (or taps a link), presses Start in Telegram and confirms
// there. The page only asks for the pairing and polls where it stands.
//
// Loaded through window.__ModuleLoader__.load; the factory RETURNS a plugin object and, on any error, a disabled one, so the GUI is preserved.
window.__ModuleLoader__.load({
  id: '@local/kybernos-kyber',
  factory (require) {
    try {
      const React = require('react')
      const h = React.createElement

      // ── language: French is the source, English the pair; a translated language is looked up by its French text ──
      const lang = () => {
        try { return String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : (document.documentElement.lang || 'en')) } catch (e) { return 'en' }
      }
      const kt = (fr, en) => {
        const l = lang()
        if (l === 'kybernos' || l.slice(0, 2) === 'fr') return fr
        if (l === 'en') return en
        try {
          const a = window.__KB_I18N_ACTIVE__
          if (a !== null && a !== undefined && a.dict !== null && typeof a.dict === 'object' && typeof a.dict[fr] === 'string') return a.dict[fr]
        } catch (e) { /* no dictionary: English */ }
        return en
      }
      // `{NAME}` is the assistant's name (the one constant below): every sentence says it through the token.
      const fill = (text, p) => text.replace(/\{(\w+)\}/g, (m, k) => (p !== undefined && p[k] !== undefined ? String(p[k]) : (k === 'NAME' ? NAME : m)))
      // What the person calls their own assistant: the one place to change it here (the sidebar row's label is `kbui.kyber` in kybernos-plugin).
      const NAME = 'Kaby'
      // [fr, en] pairs, by key, in ONE table so that a test can check both sides of every pair.
      const S = {
        title: ['{NAME}', '{NAME}'],
        // header and intro
        heroH: ['Ton assistant, dans ta poche.', 'Your assistant, in your pocket.'],
        // What {NAME} is, in one picture (the owner's): a phone with a remote control, working on the desktop. Said on the page, above the tiles of the strip, and by the help card.
        intro: ['{NAME}, c’est comme un téléphone avec télécommande : tu lui parles d’ici ou depuis Telegram, et il travaille sur ton ordinateur. Un ordinateur dans le cloud peut prendre le relais quand le tien est éteint. Avant de modifier quoi que ce soit, il te demande.', '{NAME} is like a phone with a remote control: you talk to it from here or from Telegram, and it works on your desktop. A cloud computer can take over when yours is off. Before it changes anything, it asks you.'],
        b1h: ['Demande de n’importe où', 'Ask from anywhere'], b1p: ['Ici, ou depuis ton téléphone sur Telegram. C’est la même conversation.', 'Here, or from your phone on Telegram. It is the same conversation.'],
        b2h: ['Il travaille pendant ton absence', 'It keeps working while you are away'], b2p: ['Il a son propre ordinateur, qui se réveille quand il a du travail.', 'It has its own computer, which wakes up when it has work to do.'],
        b3h: ['Tu gardes la main', 'You stay in control'], b3p: ['Avant d’agir, il demande : Autoriser, Refuser ou Autoriser pour cette tâche.', 'Before it acts, it asks: Allow, Refuse, or Allow for this task.'],
        stOn: ['Telegram connecté', 'Telegram connected'], stOff: ['Telegram non connecté', 'Telegram not connected'], stWait: ['Telegram en attente', 'Telegram waiting'], stNone: ['Telegram indisponible', 'Telegram unavailable'],
        // the strip: ONE line, three states (the remote control, Telegram, the computer) and the way to the screen that sets them up
        setUp: ['Régler…', 'Set up…'], soon: ['Bientôt', 'Soon'], 
        remote: ['Contrôle à distance', 'Remote control'],
        rmChipReady: ['Contrôle à distance · prêt', 'Remote control · ready'], rmChip1: ['Contrôle à distance · 1 téléphone', 'Remote control · 1 phone'], rmChipN: ['Contrôle à distance · {n} téléphones', 'Remote control · {n} phones'],
        rmChipOff: ['Contrôle à distance · désactivé', 'Remote control · off'], rmChipNone: ['Contrôle à distance · pas encore proposé', 'Remote control · not offered yet'],
        rmChipLocked: ['Contrôle à distance · hors de ton offre', 'Remote control · not in your plan'],
        rmSubReady: ['Actif, prêt à relier un téléphone · aucun téléphone relié', 'On, ready to pair · no phone linked'], rmSub1: ['Actif · 1 téléphone relié', 'On · 1 phone linked'], rmSubN: ['Actif · {n} téléphones reliés', 'On · {n} phones linked'],
        rmSubOff: ['Désactivé', 'Off'], rmSubNone: ['Pas encore proposé par ce serveur', 'Not offered by this server yet'],
        // The words of the phone link's paywall (kybernos-mobile): the same plan, the same sentence, wherever it is said.
        rmSubLocked: ['Non inclus dans ton offre', 'Not included in your plan'],
        connect: ['Connecter', 'Connect'], manageRow: ['Gérer', 'Manage'],
        // Telegram's chip on the strip: short, like the other two (the page's own chip keeps the long words, `st*`)
        // telegram
        telegram: ['Telegram', 'Telegram'],
        cH: ['Connecter Telegram', 'Connect Telegram'],
        s1: ['Scanne ce code avec l’appareil photo de ton téléphone. Sur le téléphone, touche « Ouvrir Telegram ».', 'Scan this code with your phone’s camera. On a phone, tap “Open Telegram”.'],
        s2: ['Dans Telegram, touche Démarrer (ou Redémarrer si tu as déjà utilisé ce bot).', 'In Telegram, tap Start (or Restart if you have used this bot before).'],
        s3: ['Touche « Oui, c’est moi ».', 'Tap “Yes, it’s me”.'],
        openTg: ['Ouvrir Telegram', 'Open Telegram'],
        // Nothing arrived after a while (measured on dev: on a bot the person already used, the link only opens the chat and the Start must be pressed): what to do, and the
        // message to send by hand, already shown. The app link opens Telegram itself on this computer, without the t.me page in between.
        openApp: ['Dans l’appli Telegram de cet ordinateur', 'In the Telegram app on this computer'],
        stuckH: ['Rien n’est arrivé ?', 'Nothing arrived?'],
        stuckP: ['Telegram a peut-être seulement ouvert la conversation avec {bot} : touche Démarrer (ou Redémarrer) en bas de l’écran. Sinon, envoie-lui ce message :', 'Telegram may only have opened the chat with {bot}: tap Start (or Restart) at the bottom of the screen. Otherwise send it this message:'],
        tgNone: ['Pas connecté', 'Not connected'], tgCode: ['Code à scanner', 'Code to scan'], tgWait2: ['En attente de ton accord', 'Waiting for your OK'],
        tgExp: ['Code expiré', 'Code expired'], tgDec: ['Refusé dans Telegram', 'Refused in Telegram'], tgTak: ['Déjà utilisé par un autre compte', 'Already used by another account'],
        tgBot: ['Compte déjà créé par le bot', 'Account already made by the bot'],
        noCam: ['Pas de caméra ni d’application ? Écrire un code à la place', 'No camera or no app? Write a code instead'],
        codeIntro: ['Dans Telegram, ouvre {bot} et écris :', 'In Telegram, open {bot} and write:'], codeCopy: ['Copier', 'Copy'], codeCopied: ['Copié', 'Copied'],
        expiresIn: ['Expire dans {t}', 'Expires in {t}'], newCode: ['Nouveau code', 'New code'],
        preparing: ['Préparation du code…', 'Preparing the code…'],
        scH: ['Presque fini : confirme dans Telegram', 'Almost done: confirm in Telegram'],
        scP: ['Telegram indique : {who}. Touche « Oui, c’est moi » dans la conversation avec {NAME}.', 'Telegram says: {who}. Tap “Yes, it’s me” in the chat with {NAME}.'],
        scWait: ['En attente de ton tap…', 'Waiting for your tap…'], notMe: ['Ce n’est pas moi : annuler', 'Not me: cancel'],
        linked: ['Connecté : {name}', 'Connected: {name}'],
        paused: ['En pause : écris /resume au bot pour reprendre.', 'Paused: write /resume to the bot to resume.'],
        blocked: ['Le bot est bloqué dans Telegram : débloque-le pour recevoir les réponses.', 'The bot is blocked in Telegram: unblock it to receive answers.'],
        openBot: ['Ouvrir', 'Open'], discQ: ['Déconnecter Telegram ?', 'Disconnect Telegram?'], confirm: ['Confirmer', 'Confirm'], cancel: ['Annuler', 'Cancel'],
        exH: ['Ce code a expiré', 'This code has expired'], exP: ['Un code est valable 5 minutes et ne sert qu’une fois.', 'A code is good for 5 minutes and works once.'],
        deH: ['Rien n’a été connecté', 'Nothing was connected'], deP: ['Tu as touché « Non » dans Telegram.', 'You tapped “No” in Telegram.'],
        taH: ['Ce Telegram est déjà connecté à un autre compte', 'This Telegram is already connected to another account'],
        taP: ['Déconnecte-le d’abord dans l’autre compte (écris /unlink à {NAME} dans Telegram), puis reviens ici.', 'Disconnect it from the other account first (write /unlink to {NAME} in Telegram), then come back here.'],
        bmH: ['Ce Telegram a déjà un compte créé par le bot', 'This Telegram already has an account made by the bot'],
        bmP: ['Rattacher ce Telegram à ton compte n’est pas encore possible. En attendant, continue à utiliser le bot tel quel.', 'Attaching this Telegram to your account is not possible yet. Meanwhile, keep using the bot as it is.'],
        // The Telegram row says WHY it cannot be turned on, and what to do about it (a bot there, no bot on this server, a server too old for the pairing routes).
        offWhy: ['Ce serveur n’a pas de bot Telegram. Passe sur un serveur qui en a un, comme Kybernos Cloud.', 'This server has no Telegram bot. Switch to a server that has one, such as Kybernos Cloud.'],
        // On Kybernos Cloud itself « switch to Kybernos Cloud » would be nonsense: there the bot exists and its owner has not switched it on.
        offWhyHere: ['Telegram n’est pas encore activé sur ce serveur.', 'Telegram is not switched on yet on this server.'],
        oldWhy: ['Ce serveur ne sait pas encore relier Telegram.', 'This server does not support linking Telegram yet.'],
        oldH: ['Ce serveur ne relie pas encore Telegram', 'This server cannot link Telegram yet'],
        switchServer: ['Changer de serveur', 'Switch server'],
        connectPage: ['Kybernos Connect', 'Kybernos Connect'],
        discSub: ['Déconnecté · {why}', 'Disconnected · {why}'], reconnect: ['Reconnecter', 'Reconnect'], unlinkBtn: ['Déconnecter', 'Disconnect'],
        linkTg: ['Relier Telegram', 'Link Telegram'], linkWa: ['Relier WhatsApp', 'Link WhatsApp'], otherWays: ['Autres façons de relier', 'Other ways to link'],
        n1: ['Ouvre Telegram', 'Open Telegram'], n2: ['Touche Démarrer', 'Tap Start'], n3: ['Touche « Oui, c’est moi »', 'Tap “Yes, it’s me”'],
        waN1: ['Ouvre WhatsApp', 'Open WhatsApp'], waN2: ['Envoie le message déjà écrit', 'Send the message already typed'], waN3: ['Réponds 1', 'Answer 1'],
        oneTime: ['Code à usage unique, encore {t}', 'One-time code, {t} left'],
        ofH: ['Telegram n’est pas activé sur ce serveur', 'Telegram is not turned on on this server'],
        ofP: ['Ce serveur n’a pas de bot Telegram : il en faut un pour connecter Telegram.', 'This server has no Telegram bot: one is needed to connect Telegram.'],
        pe: ['Impossible de préparer le code pour l’instant.', 'The code cannot be prepared right now.'],
        peRate: ['Trop d’essais : réessaie dans une minute.', 'Too many tries: try again in a minute.'],
        retry: ['Réessayer', 'Try again'],
        // The Kybernos Connect page's blocks: {NAME}, with the messaging apps it answers from and
        // the computer it works on, each saying what it does and what it never does.
        kabyTag: ['Demande toujours d’abord', 'Always asks first'],
        doesK: ['Ce que ça fait', 'It does'], neverK: ['Jamais', 'Never'],
        msgDoes: ['{NAME} te répond là, même quand cet ordinateur est éteint. Les messageries reliées partagent une seule conversation et une seule mémoire.', '{NAME} answers you there, even when this computer is off. Linked apps share one conversation and one memory.'],
        msgNever: ['Une messagerie ne contrôle jamais cet ordinateur : {NAME} demande ton accord avant d’agir.', 'A messaging app never controls this computer: {NAME} asks for your OK before it acts.'],
        beta: ['Bêta', 'Beta'],
        // WhatsApp (ADR 0053 § 13.8, a beta bridge: one number that Kybernos owns). The row is « not available » until a server says it has the door (`whatsapp` in the host's answer,
        // like `telegram`), « unreachable » while the server has the door but no bridge is open, then the same pairing as Telegram's: a code to scan, the message already typed, a « 1 » to answer.
        waOff: ['Pas encore disponible sur ce serveur', 'Not available on this server yet'],
        waClosed: ['Le numéro WhatsApp de {NAME} n’est pas joignable pour l’instant.', '{NAME}’s WhatsApp number is not reachable right now.'],
        waS1: ['Scanne ce code avec l’appareil photo de ton téléphone. Sur le téléphone, touche « Ouvrir WhatsApp ».', 'Scan this code with your phone’s camera. On a phone, tap “Open WhatsApp”.'],
        waS2: ['Dans WhatsApp, envoie le message déjà écrit.', 'In WhatsApp, send the message that is already typed.'],
        waS3: ['Réponds 1 à la question de {NAME}.', 'Answer 1 to {NAME}’s question.'],
        openWa: ['Ouvrir WhatsApp', 'Open WhatsApp'],
        waWait2: ['En attente de ta réponse', 'Waiting for your answer'], waDec: ['Refusé dans WhatsApp', 'Refused in WhatsApp'],
        waScH: ['Presque fini : réponds dans WhatsApp', 'Almost done: answer in WhatsApp'],
        waScP: ['WhatsApp indique : {who}. Réponds 1 dans la conversation avec {NAME}.', 'WhatsApp says: {who}. Answer 1 in the chat with {NAME}.'],
        waScWait: ['En attente de ta réponse…', 'Waiting for your answer…'],
        waLinked: ['Connecté : {name}. {NAME} répond dans les 24 h qui suivent ton message.', 'Connected: {name}. {NAME} answers within 24 hours of your message.'],
        waPaused: ['En pause : écris resume à {NAME} dans WhatsApp pour reprendre.', 'Paused: write resume to {NAME} in WhatsApp to resume.'],
        waCH: ['Connecter WhatsApp', 'Connect WhatsApp'],
        waDiscQ: ['Déconnecter WhatsApp ?', 'Disconnect WhatsApp?'],
        waDeP: ['Tu as répondu 2 dans WhatsApp.', 'You answered 2 in WhatsApp.'],
        waTaH: ['Ce WhatsApp est déjà connecté à un autre compte', 'This WhatsApp is already connected to another account'],
        waTaP: ['Déconnecte-le d’abord dans l’autre compte (écris unlink à {NAME} dans WhatsApp), puis reviens ici.', 'Disconnect it from the other account first (write unlink to {NAME} in WhatsApp), then come back here.'],
        waOfH: ['WhatsApp n’est pas disponible ici', 'WhatsApp is not available here'],
        waDown: ['Le numéro WhatsApp n’est pas joignable pour l’instant : réessaie dans quelques minutes.', 'The WhatsApp number is not reachable right now: try again in a few minutes.'],
        waCodeIntro: ['Dans WhatsApp, écris au +{number} :', 'In WhatsApp, write to +{number}:'],
        imMac: ['Réservé aux Mac', 'Mac only'],
        // Kybernos Connect, « on this computer » (host: local-connections.mjs).
        lcLead: ['Tes connexions : les façons de joindre {NAME} et tes agents.', 'Your connections: the ways to reach {NAME} and your agents.'],
        lcNewFor: ['Nouvelle connexion pour {who}', 'New connection for {who}'],
        lcTalk: ['Parler à tes agents', 'Talk to your agents'],
        lcTalkTo: ['Parler à {who}', 'Talk to {who}'],
        lcOpenHere: ['Ouvrir cet ordinateur d’ailleurs', 'Open this computer from elsewhere'],
        lcOtherAi: ['Laisser une autre IA utiliser {NAME}', 'Let another AI use {NAME}'],
        lcTgSub: ['Une minute environ', 'About a minute'],
        lcMailSub: ['Option payante de ton offre', 'Paid option of your plan'],
        lcPhoneSub: ['Appels et SMS, option payante de ton offre', 'Calls and SMS, paid option of your plan'],
        lcPhoneDev: ['Téléphone', 'Phone'],
        lcPhoneDevSub: ['Avec l’app {NAME}, de n’importe où', 'With the {NAME} app, from anywhere'],
        lcBrowsersSub: ['Même réseau, sans compte', 'Same network, no account'],
        lcWhichTg: ['Quel bot Telegram ?', 'Which Telegram bot?'],
        lcWhichWa: ['Quel WhatsApp ?', 'Which WhatsApp?'],
        lcKabyBot: ['Le bot de {NAME}', '{NAME}’s bot'],
        lcKabyNum: ['Le numéro de {NAME}', '{NAME}’s number'],
        lcOwnBot: ['Un bot à toi', 'A bot of yours'],
        lcOwnNum: ['Un numéro à toi', 'A number of yours'],
        lcSimplest: ['Le plus simple', 'Simplest'],
        lcAlready: ['Déjà connecté', 'Already connected'],
        lcAlwaysKaby: ['Toujours {NAME}', 'Always {NAME}'],
        lcEven: ['Répond même quand cet ordinateur est éteint', 'Answers even when this computer is off'],
        lcEven2: ['Marche même quand cet ordinateur est éteint', 'Works even when this computer is off'],
        lcOneCode: ['Un code à scanner, rien à créer', 'One code to scan, nothing to create'],
        lcWa24: ['{NAME} répond dans les 24 heures après ton message', '{NAME} answers within 24 hours of your message'],
        lcWithAccount: ['Compris dans ton compte Kybernos', 'Comes with your Kybernos account'],
        lcSignFirst: ['Connecte-toi d’abord à ton compte Kybernos', 'Sign in to your Kybernos account first'],
        lcAnyAgent: ['{NAME}, un agent ou une équipe y répond, au choix', '{NAME}, an agent or a team answers there, as you choose'],
        lcNoAccount: ['Sans compte, tant que cet ordinateur est allumé', 'No account, while this computer is on'],
        lcMinute: ['Le bot se crée dans Telegram, en une minute', 'You create the bot in Telegram, in a minute'],
        lcSecond: ['Il faut un deuxième numéro, jamais ton numéro principal', 'It takes a second number, never your main one'],
        lcSignIn: ['Se connecter', 'Sign in'],
        lcSignH: ['Connecte-toi pour plus de façons de te relier', 'Sign in for more ways to connect'],
        lcSignP: ['{NAME} sur Telegram et WhatsApp, cet ordinateur éteint, ton téléphone, l’e-mail et les appels.', '{NAME} on Telegram and WhatsApp with this computer off, your phone, e-mail and calls.'],
        lcOne: ['Connexion', 'Connection'],
        lcBack: ['Retour', 'Back'],
        lcWhoQ: ['Qui répond ici ?', 'Who answers here?'],
        lcWhoSub: ['Un seul à la fois. Tu peux changer quand tu veux.', 'One agent at a time. You can change it whenever you want.'],
        lcKabySub: ['Ton assistant, par défaut', 'Your assistant, the default'],
        lcTeamOf: ['Équipe de {n}', 'Team of {n}'],
        lcOneAgent: ['Un agent', 'One agent'],
        lcNoTeams: ['Crée un agent ou une équipe dans Équipes d’agents IA : tu pourras le choisir ici.', 'Create an agent or a team in AI Agent Teams: you can then pick it here.'],
        lcSave: ['Enregistrer', 'Save'],
        lcFinish: ['Terminer', 'Finish'],
        lcDrop: ['Supprimer', 'Remove'],
        lcChange: ['Changer', 'Change'],
        lcSaidWho: ['{who} répond ici maintenant.', '{who} answers here now.'],
        lcSaidOff: ['Déconnectée. La connexion reste dans la liste.', 'Disconnected. The connection stays in the list.'],
        lcAnswers: ['{who} répond ici', '{who} answers here'],
        lcAnswersKaby: ['Tu peux donner cette connexion à un de tes agents ou à une équipe.', 'You can give this connection to one of your agents or teams.'],
        lcAnswersTeam: ['Avec ses propres instructions et ses membres.', 'With its own instructions and members.'],
        lcGone: ['L’agent choisi ici n’existe plus : {NAME} répond à sa place.', 'The agent chosen here no longer exists: {NAME} answers instead.'],
        lcOwnTg: ['Ce bot est celui de {NAME}. Pour donner sa propre conversation à une équipe, ajoute un bot à toi.', 'This bot is {NAME}’s own. To give a team its own chat, add a bot of yours.'],
        lcOwnWa: ['Ce numéro est celui de {NAME}. Pour donner le sien à une équipe, ajoute un numéro à toi.', 'This number is {NAME}’s own. To give a team its own, add a number of yours.'],
        lcStep: ['Étape {n} sur {of}', 'Step {n} of {of}'],
        lcCut: ['Déconnectée', 'Disconnected'],
        lcCutSub: ['À relier de nouveau pour s’en servir', 'Link it again to use it'],
        lcOffline: ['Hors ligne', 'Offline'],
        lcOffWord: ['Désactivé', 'Off'],
        lcNotInPlan: ['Hors de ton offre', 'Not in your plan'],
        lcBlocked: ['Bloqué dans Telegram', 'Blocked in Telegram'],
        lcWhileOn: ['Répond tant que cet ordinateur est allumé', 'Answers while this computer is on'],
        lcAppRow: ['App {NAME} sur ton téléphone', '{NAME} app on your phone'],
        lcAppRowSub: ['Ouvre cet ordinateur, contrôle complet', 'Opens this computer, full control'],
        lcMcpRowSub: ['Un autre assistant confie des tâches à {NAME}', 'Another assistant hands tasks to {NAME}'],
        lcColConn: ['Connexion', 'Connection'],
        lcColWho: ['Qui répond', 'Who answers'],
        lcColState: ['État', 'Status'],
        lcMore: ['Voir {n} de plus', 'Show {n} more'],
        lcEmptyH: ['Aucune connexion pour l’instant', 'No connection yet'],
        lcDraftsTg1: ['1 bot Telegram pas terminé', '1 Telegram bot not finished'],
        lcDraftsTgN: ['{n} bots Telegram pas terminés', '{n} Telegram bots not finished'],
        lcDrafts1: ['1 connexion pas terminée', '1 connection not finished'],
        lcDraftsN: ['{n} connexions pas terminées', '{n} connections not finished'],
        lcDraftsSub1: ['Ajoutée, mais jamais reliée.', 'It was added but never linked.'],
        lcDraftsSubN: ['Ajoutées, mais jamais reliées.', 'They were added but never linked.'],
        lcActivity: ['Activité', 'Activity'],
        lcSum: ['{n} échanges en 7 jours · {t} aujourd’hui', '{n} messages in 7 days · {t} today'],
        lcWorksOn: ['{NAME} travaille sur', '{NAME} works on'],
        lcTooMany: ['Tu as atteint le nombre maximum de connexions sur cet ordinateur.', 'You have reached the maximum number of connections on this computer.'],
        lcWhich: ['Nouvelle connexion', 'New connection'],
        lcOrderMail: ['Une adresse e-mail @kaby.app s’ajoute à ton abonnement : elle se commande dans Mon compte, puis elle apparaît ici.', 'An @kaby.app e-mail address is added to your subscription: you order it in My account, then it shows up here.'],
        lcOrderTel: ['Un numéro de téléphone (appels et SMS) s’ajoute à ton abonnement : il se commande dans Mon compte, puis il apparaît ici.', 'A phone number (calls and SMS) is added to your subscription: you order it in My account, then it shows up here.'],
        lcOrderGo: ['Continuer dans Mon compte ↗', 'Continue in My account ↗'],
        lcMail: ['Adresse e-mail', 'E-mail address'],
        lcBrowsers: ['Un autre navigateur', 'Another browser'],
        lcMcp: ['{NAME} MCP', '{NAME} MCP'],
        lcPanelClose: ['Fermer', 'Close'],
        lcPanelGone: ['Ce module n’est pas chargé ici.', 'This module is not loaded here.'],
        lcPhone: ['Numéro de téléphone', 'Phone number'],
        lcEmpty: ['Ajoute Telegram pour parler à {NAME} depuis ton téléphone. Cela prend une minute environ.', 'Add Telegram to talk to {NAME} from your phone. It takes about a minute.'],
        lcNewTg: ['Nouveau bot Telegram', 'New Telegram bot'],
        lcNewWa: ['Nouveau numéro WhatsApp', 'New WhatsApp number'],
        lcToSet: ['À régler', 'To set up'],
        lcLinked: ['Connectée', 'Connected'],
        lcProblem: ['Problème', 'Problem'],
        lcHere: ['Sur cet ordinateur', 'On this computer'],
        lcHereSub: ['sans compte, tant que l’ordinateur est allumé', 'no account, while the computer is on'],
        lcShared: ['Bot Kybernos partagé', 'Shared Kybernos bot'],
        lcCloud: ['Toujours allumé, dans le cloud', 'Always on, in the cloud'],
        lcWhere: ['Où elle tourne', 'Where it runs'],
        lcUnlink: ['Déconnecter', 'Disconnect'],
        lcRetry: ['Réessayer', 'Try again'],
        lcRemove: ['Supprimer', 'Remove'],
        lcRemoveQ: ['Supprimer cette connexion ? Son jeton ou ses clés sont effacés de cet ordinateur.', 'Remove this connection? Its token or keys are erased from this computer.'],
        lcTwin: ['Ce bot est déjà relié dans une autre connexion.', 'This bot is already linked in another connection.'],
        lcKabyTg: ['Bot Telegram de {NAME}', '{NAME}’s Telegram bot'],
        lcKabyWa: ['WhatsApp de {NAME}', '{NAME}’s WhatsApp'],
        lcAccount: ['Avec ton compte Kybernos', 'With your Kybernos account'],
        lcTileConnSub: ['{ok} connectées · {todo} à régler', '{ok} connected · {todo} to set up'],
        lcTileAgents: ['Répondent : {who}', 'Answering: {who}'],
        lcTileMsgs7: ['7 jours', '7 days'],
        lcTileMsgs28: ['4 semaines', '4 weeks'],
        lcChart: ['Échanges', 'Messages'],
        lcPeriod: ['Période', 'Period'],
        lcDays: ['dim.,lun.,mar.,mer.,jeu.,ven.,sam.', 'Sun,Mon,Tue,Wed,Thu,Fri,Sat'],
        lcWeek: ['Sem. {n}', 'Wk {n}'],
        lcWeekLong: ['Semaine du {d}', 'Week of {d}'],
        lcTotal: ['{n} échanges', '{n} messages'],
        lcNoMsg: ['Pas encore d’échange', 'No messages yet'],
        lcByAgent: ['Qui a répondu', 'Who answered'],
        lcSearch: ['Rechercher une connexion ou un agent', 'Search a connection or an agent'],
        lcFilter: ['Filtrer', 'Filter'],
        lcAll: ['Toutes', 'All'],
        lcNone: ['Aucune connexion ne correspond.', 'No connection matches.'],
        // The person's own Telegram bot, answered by THIS computer (host: local-telegram.mjs): no account, no server, while the computer is on and Kybernos open.
        ownStarting: ['Connexion à Telegram…', 'Connecting to Telegram…'],
        ownWaiting: ['Plus qu’une étape : appuie sur Démarrer dans @{bot}.', 'One step left: tap Start in @{bot}.'],
        ownReady: ['@{bot} répond à {owner} tant que cet ordinateur est allumé.', '@{bot} answers {owner} while this computer is on.'],
        ownYou: ['toi', 'you'],
        ownRefused: ['Telegram refuse ce jeton. Crée-en un nouveau chez @BotFather.', 'Telegram refuses this token. Make a new one with @BotFather.'],
        ownNet: ['Telegram ne répond pas pour l’instant. Nouvel essai bientôt.', 'Telegram is not answering right now. Trying again soon.'],
        ownConflict: ['Un autre programme lit déjà ce bot. Arrête-le, ou crée un autre bot.', 'Another program already reads this bot. Stop it, or make another bot.'],
        ownS1: ['Ouvre @BotFather, envoie /newbot et choisis un nom.', 'Open @BotFather, send /newbot and pick a name.'],
        ownS2: ['Copie sa réponse et colle-la ici : le bot se relie tout seul.', 'Copy its answer and paste it here: the bot links by itself.'],
        ownS3: ['Ouvre ton bot et appuie sur Démarrer : il ne répondra qu’à toi.', 'Open your bot and tap Start: it will answer only you.'],
        ownFather: ['Ouvrir @BotFather', 'Open @BotFather'],
        ownScan: ['Ou scanne ce code avec ton téléphone.', 'Or scan this code with your phone.'],
        ownChecking: ['Vérification auprès de Telegram…', 'Checking with Telegram…'],
        ownLast: ['Dernière étape : ouvre ton bot et appuie sur Démarrer. Il ne répondra qu’à toi.', 'Last step: open your bot and tap Start. It will answer only you.'],
        ownOpenBot: ['Ouvrir @{bot}', 'Open @{bot}'],
        ownPh: ['Colle ici la réponse de BotFather (ou le jeton seul)', 'Paste BotFather’s answer here (or the token alone)'],
        ownLink: ['Relier', 'Link'],
        ownKeep: ['Le jeton reste sur cet ordinateur, lisible par toi seul. {NAME} te demande ton accord sur cet écran avant d’agir.', 'The token stays on this computer, readable by you alone. {NAME} asks for your OK on this screen before it acts.'],
        ownBad: ['Ce n’est pas un jeton de bot : il ressemble à 123456789:AA… suivi de 35 caractères.', 'This is not a bot token: it looks like 123456789:AA… followed by 35 characters.'],
        ownErr: ['Le bot n’a pas pu être relié. Réessaie.', 'The bot could not be linked. Try again.'],
        // The person's own WhatsApp, answered by THIS computer (host: local-whatsapp.mjs).
        owaWarn: ['Utilise un deuxième numéro, jamais ton numéro principal : WhatsApp peut bloquer un numéro relié ainsi, sans prévenir.', 'Use a second number, never your main one: WhatsApp can block a number linked this way, without notice.'],
        owaWhat: ['WhatsApp est installé sur cet ordinateur au premier lien (une à deux minutes). Puis tu scannes un code avec le téléphone du numéro à relier.', 'WhatsApp is installed on this computer at the first link (one or two minutes). Then you scan a code with the phone of the number to link.'],
        owaGo: ['Relier un numéro', 'Link a number'],
        owaInstalling: ['Installation de WhatsApp sur cet ordinateur… une à deux minutes.', 'Installing WhatsApp on this computer… one or two minutes.'],
        owaStarting: ['Connexion à WhatsApp…', 'Connecting to WhatsApp…'],
        owaQr: ['Scanne le code avec le téléphone du numéro à relier.', 'Scan the code with the phone of the number to link.'],
        owaQ1: ['Sur ce téléphone, ouvre WhatsApp.', 'On that phone, open WhatsApp.'],
        owaQ2: ['Réglages, puis Appareils connectés, puis Connecter un appareil.', 'Settings, then Linked devices, then Link a device.'],
        owaQ3: ['Scanne ce code.', 'Scan this code.'],
        owaWaiting: ['{me} est relié. Dernière étape : depuis ton numéro habituel, envoie ce code à {me}.', '{me} is linked. Last step: from your usual number, send this code to {me}.'],
        owaReady: ['{me} te répond, à toi seul, tant que cet ordinateur est allumé.', '{me} answers you, and only you, while this computer is on.'],
        owaStrangers: ['Tes contacts qui écrivent à ce numéro ne reçoivent aucune réponse de {NAME}.', 'Your contacts who write to this number get no answer from {NAME}.'],
        owaErr_npm_missing: ['npm est introuvable sur cet ordinateur : installe Node.js, puis réessaie.', 'npm cannot be found on this computer: install Node.js, then try again.'],
        owaErr_install_failed: ['L’installation de WhatsApp a échoué (connexion à Internet ?). Réessaie.', 'Installing WhatsApp failed (Internet connection?). Try again.'],
        owaErr_logged_out: ['Ce numéro a été déconnecté depuis le téléphone. Relie-le de nouveau.', 'This number was disconnected from the phone. Link it again.'],
        owaErr_other: ['WhatsApp ne répond pas pour l’instant. Éteins puis rallume pour réessayer.', 'WhatsApp is not answering right now. Switch off and on to try again.'],
        // computer
        compH: ['Ordinateur de {NAME}', '{NAME}’s computer'], 
        // « This computer » is the machine that runs Kybernos: a choice that needs no server and no account.
        thisComputer: ['Cet ordinateur', 'This computer'], thisPhone: ['Ce téléphone', 'This phone'], ready: ['Prêt', 'Ready'], cloudName: ['{name} (cloud)', '{name} (cloud)'],
        txt_local: ['{NAME} travaille sur cet ordinateur quand tu lui écris ici. Garde Kybernos ouvert.', '{NAME} works on this computer when you write to it here. Keep Kybernos open.'],
        noHome: ['Créé à ta première demande qui en a besoin.', 'Made at your first request that needs one.'],
        onRequest: ['À la demande', 'On request'],
        pickLead: ['Ordinateur lié à {NAME}', 'Computer linked to {NAME}'],
        err_computer: ['Le choix n’a pas pu être enregistré.', 'The choice could not be saved.'],
        err_computer_old: ['Ce serveur ne sait pas encore enregistrer ce choix.', 'This server cannot save this choice yet.'],
        st_running: ['Éveillé', 'Awake'], st_suspended: ['En veille', 'Asleep'], st_creating: ['Initialisation', 'Setting up'], st_resuming: ['Se réveille', 'Waking up'],
        st_suspending: ['S’endort', 'Going to sleep'], st_failed: ['En échec', 'Failed'], st_other: ['{state}', '{state}'],
        txt_running: ['Éveillé : {NAME} travaille dessus.', 'Awake: {NAME} is working on it.'],
        txt_suspended: ['En veille. Il se réveille tout seul quand {NAME} a du travail, puis se rendort.', 'Asleep. It wakes by itself when {NAME} has work, then goes back to sleep.'],
        txt_creating: ['Initialisation d’une machine dédiée pour toi. Environ une minute.', 'Setting up a machine dedicated to you. About a minute.'], txt_resuming: ['Il se réveille.', 'It is waking up.'], txt_suspending: ['Il s’endort.', 'It is going to sleep.'],
        txt_failed: ['Il n’a pas démarré. {NAME} réessaiera au prochain message.', 'It did not start. {NAME} will try again at the next message.'],
        pr_hours: ['Les heures d’exécution du mois sont utilisées.', 'This month’s run hours are used up.'], pr_other: ['Il est en pause.', 'It is paused.'],
        wake: ['Réveiller', 'Wake up'], sleep: ['Mettre en veille', 'Put to sleep'], openPc: ['Ouvrir', 'Open'],
        upsell: ['Offre Free : réveil automatique seulement.', 'Free plan: automatic wake only.'],
        upgrade: ['Passer à une offre payante', 'Upgrade to a paid plan'],
        manage: ['Gérer dans mon compte', 'Manage in my account'],
        // the native conversation
        openChat: ['Ouvrir la conversation avec {NAME}', 'Open the conversation with {NAME}'],
        openChatHint: ['Une vraie conversation Kybernos : même composeur, même rendu, avec la mémoire de ton compte. Ce qui s’y dit va aussi sur le fil que {NAME} partage avec Telegram.', 'A real Kybernos chat: same composer, same rendering, with your account’s memory. What is said there also goes on the thread {NAME} shares with Telegram.'],
        openChatFail: ['La conversation n’a pas pu s’ouvrir.', 'The conversation could not be opened.'],
        // states of the whole
        refresh: ['Actualiser', 'Refresh'],
        signedOut: ['Connecte-toi à Kybernos pour voir ton {NAME}.', 'Sign in to Kybernos to see your {NAME}.'],
        failed: ['Impossible de lire l’état pour l’instant.', 'The state cannot be read right now.'],
        loading: ['Lecture…', 'Reading…'],
        // one channel's messages, paused without disconnecting it (golden J.14)
        muteH: ['Messages de {who}', 'Messages from {who}'],
        muteOn: ['Actifs : {who} répond ici.', 'On: {who} answers here.'],
        muteOff: ['En pause : {who} n’envoie plus rien ici, la connexion reste. Ce que tu écris pendant la pause n’est pas lu.', 'Paused: {who} sends nothing here, the connection stays. What you write during the pause is not read.'],
        mutePaused: ['En pause', 'Paused'],
        muteCloudOn: ['Actifs. Pour couper ses messages ici sans te déconnecter, écris /pause au bot dans Telegram.', 'On. To pause its messages here without disconnecting, write /pause to the bot in Telegram.'],
        muteCloudOff: ['En pause : plus aucun message ni demande ici. Écris /resume au bot pour reprendre.', 'Paused: no more messages or requests here. Write /resume to the bot to resume.'],
        muteCloudWaOn: ['Actifs. Pour couper ses messages ici sans te déconnecter, écris pause à {NAME} dans WhatsApp.', 'On. To pause its messages here without disconnecting, write pause to {NAME} in WhatsApp.'],
        muteCloudWaOff: ['En pause : plus aucun message ni demande ici. Écris resume à {NAME} dans WhatsApp pour reprendre.', 'Paused: no more messages or requests here. Write resume to {NAME} in WhatsApp to resume.'],
        muteOpen: ['Ouvrir la conversation', 'Open the chat'],
      }

      const L = (key, p) => { const pair = S[key]; return pair === undefined ? key : fill(kt(pair[0], pair[1]), p) }

      // ═══ the model: pure, no DOM, tested without a browser ═══════════════════════════════════════════════════════
      const asObj = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : null)
      const clock = (secs) => { const n = Math.max(0, Math.floor(secs)); return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0') }
      /** What the page shows, from what the two routes said. `kyber` is the answer of /kybernos-cloud/kyber (or null), `server` the one of /kybernos-cloud/server. */
      const derive = (kyber, server) => {
        const k = asObj(kyber)
        if (k === null || k.ok !== true) return { kind: 'failed' }
        if (k.connected !== true) return { kind: 'signedOut' }
        const s = asObj(server) !== null ? asObj(asObj(server).server) : null
        const api = s !== null && typeof s.api === 'string' && /^https?:\/\//.test(s.api) ? s.api.replace(/\/+$/, '') : ''
        const t = asObj(k.telegram)
        // Three states of the door: a bot there (offered), no bot on this server (« off »), or a server too old for the pairing routes (« old »: the host saw a 404 on
        // them). No bot is the answer that tells where to go, so it wins when both are true. A host that does not say claims nothing (the door is read as before).
        const noBot = t !== null && !(t.configured === true && t.enabled === true)
        const tooOld = k.pairing === 'unsupported'
        let telegram = { state: noBot || !tooOld ? 'off' : 'old' }
        if (!noBot && !tooOld && t !== null && t.configured === true && t.enabled === true) {
          const linked = asObj(t.linked)
          const bot = typeof t.bot === 'string' && /^[A-Za-z0-9_]{3,64}$/.test(t.bot) ? t.bot : ''
          telegram = linked === null
            ? { state: 'unlinked', botUrl: bot === '' ? '' : 'https://t.me/' + bot }
            : { state: 'linked', name: String(linked.display || ''), since: String(linked.linked_at || ''), paused: linked.paused === true, blocked: linked.blocked === true, botUrl: bot === '' ? '' : 'https://t.me/' + bot }
        }
        // WhatsApp: `off` unless the host forwards a `whatsapp` object the way it forwards `telegram` (a server without the door says nothing of it); with the door, `closed` while
        // no bridge is open (nothing can be paired or answered), `unlinked` when a code can be asked for, `linked` once the person's number is connected.
        const wa = asObj(k.whatsapp)
        let whatsapp = { state: 'off' }
        if (wa !== null && wa.configured === true && wa.enabled === true) {
          const wl = asObj(wa.linked)
          whatsapp = wl !== null
            // `broken`: linked, and the server says no bridge is open, so nothing can be received or answered.
            ? Object.assign({ state: 'linked', name: String(wl.display || ''), since: String(wl.linked_at || ''), paused: wl.paused === true }, wa.available === false ? { broken: true } : {})
            : { state: wa.available === true ? 'unlinked' : 'closed' }
        }
        const hm = asObj(k.home)
        // The person's cloud computers (the one linked to {NAME} is `home`): a few names, to choose among when there are several.
        const computers = (Array.isArray(k.computers) ? k.computers : [])
          .filter((c) => asObj(c) !== null && typeof c.id === 'string' && /^[0-9a-fA-F-]{8,40}$/.test(c.id) && typeof c.name === 'string')
          .slice(0, 20).map((c) => ({ id: c.id, name: c.name.slice(0, 60), state: String(c.state || '').slice(0, 20) }))
        const home = hm === null ? null : {
          id: typeof hm.id === 'string' && /^[0-9a-fA-F-]{8,40}$/.test(hm.id) ? hm.id : '',
          name: typeof hm.name === 'string' ? hm.name.slice(0, 60) : '',
          state: String(hm.state || ''),
          version: typeof hm.version === 'string' && hm.version !== '' ? hm.version : '',
          lastActive: typeof hm.last_active_at === 'string' ? hm.last_active_at : '',
          network: ['public', 'closed', 'list'].indexOf(String(hm.network)) >= 0 ? String(hm.network) : '',
          // `false` only when the server says so: a server that does not know the field keeps the buttons.
          manualControl: hm.manual_control !== false,
          paused: typeof hm.paused_reason === 'string' && hm.paused_reason !== '' ? (hm.paused_reason === 'hours' ? 'hours' : 'other') : '',
        }
        // Which server this is, as the host names it (the footer's helper): for the words under the Telegram row, and whether there is another to switch to.
        const sv = asObj(k.server)
        const named = { name: sv !== null && typeof sv.name === 'string' ? sv.name.slice(0, 60) : '', host: sv !== null && typeof sv.host === 'string' ? sv.host.slice(0, 80) : '', canSwitch: sv !== null && sv.can_switch === true }
        return { kind: 'ok', telegram, whatsapp, home, computers, server: named, accountUrl: api === '' ? '' : api + '/account' }
      }
      /** Which computer {NAME} works on, as the tile shows it: the person's choice (`pref`), else the cloud computer when one is already there (made at an
       *  earlier request), else this one. A view with no account or no readable server can only say « this computer »: that choice needs neither. */
      const whereOf = (pref, view) => {
        if (view === null || view === undefined || view.kind !== 'ok') return 'local'
        if (pref === 'local' || pref === 'cloud') return pref
        return view.home !== null ? 'cloud' : 'local'
      }
      /** After this long with a code on screen and no Start, the page offers help. A code is good for 5 minutes (the server's), and renews by itself `PAIR_RENEWALS` times. */
      const STUCK_AFTER_MS = 20000
      const PAIR_RENEWALS = 3
      /** What the connection card shows for a pairing (null = none yet), at `nowMs`. */
      const pairingFace = (p, nowMs, canRenew) => {
        if (p === null || p === undefined) return { kind: 'none' }
        if (typeof p.error === 'string' && p.error !== '') return { kind: 'error', code: p.error }
        if (p.state === 'done') return { kind: 'done' }
        if (p.state === 'declined') return { kind: 'declined', reason: ['user', 'taken', 'botmade'].indexOf(p.reason) >= 0 ? p.reason : 'user' }
        if (p.state === 'expired') return { kind: 'expired' }
        const end = Date.parse(String(p.expiresAt || ''))
        const left = Number.isFinite(end) ? Math.max(0, Math.floor((end - nowMs) / 1000)) : 300
        // A waiting code that ran out and that the page is about to replace (`canRenew`) keeps reading as waiting at 0:00 for the instant in between, instead of flashing « expired ».
        if (left <= 0) return canRenew === true && p.state === 'waiting' ? { kind: 'waiting', left: 0, sender: '', stuck: false } : { kind: 'expired' }
        // A code that has waited this long with no Start is « stuck »: the page says what to do instead of only counting down. Age unknown (no start time): not stuck.
        const stuck = p.state === 'waiting' && Number.isFinite(p.startedAt) && nowMs - p.startedAt >= STUCK_AFTER_MS
        return { kind: p.state === 'scanned' ? 'scanned' : 'waiting', left, sender: String(p.sender || ''), stuck }
      }
      // ═══ the store and its calls ═════════════════════════════════════════════════════════════════════════════════
      const state = {
        loading: true, view: null, at: 0, remote: null,
        pairing: null, starting: false, confirmDisc: false, showCode: false, copied: false, renewals: 0, busy: '',
        // WhatsApp's own pairing, the same fields as Telegram's above (`slotOf` picks the one a call is about).
        wa: { pairing: null, starting: false, confirmDisc: false, showCode: false, copied: false, renewals: 0 },
        kybySid: null, kybyCwd: null, opening: false, openFailed: false, openError: '', computerError: '', where: null,
      }
      try { const w = window.localStorage.getItem('kybernos-kyber.where'); if (w === 'local' || w === 'cloud') state.where = w } catch (e) { /* no storage */ }
      const listeners = new Set()
      const emit = () => { listeners.forEach((fn) => { try { fn() } catch (e) { /* a view that went away */ } }) }
      const live = () => listeners.size > 0
      const readJson = async (path) => {
        try {
          const r = await fetch(path, { credentials: 'same-origin', cache: 'no-store' })
          if (!r.ok) return null
          return await r.json()
        } catch (e) { return null }
      }
      // The phone link's status (kybernos-mobile). On the phone app's own engine the route is cut on purpose (onPhoneHost, kybernos-mobile) and never comes back: inside the app it is not
      // asked at all; anywhere else a 404 is asked once, then not again (the console filled with 404 at every open and every 30 s, phone test 2026-11-08).
      let remoteAbsent = false
      const readRemote = async () => {
        if (remoteAbsent) return null
        try { if (/KybernosHost\/[0-9][0-9A-Za-z.+-]* \((?:ios|android)\)/.test(String(window.navigator.userAgent))) { remoteAbsent = true; return null } } catch (e) { /* no navigator: asked as anywhere else */ }
        try {
          // `x-kybernos-background`: a reading nobody asked for, so a phone that is refused it says nothing (kybernos-mobile phone.mjs).
          const r = await fetch('/kybernos-mobile/remote/status', { credentials: 'same-origin', cache: 'no-store', headers: { 'x-kybernos-background': '1' } })
          if (r.status === 404) { remoteAbsent = true; return null }
          if (!r.ok) return null
          return await r.json()
        } catch (e) { return null }
      }
      const postJson = async (path, body) => {
        try {
          const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body === undefined ? {} : body) })
          if (!r.ok) return { ok: false, error: 'unreachable' }
          return await r.json()
        } catch (e) { return { ok: false, error: 'unreachable' } }
      }
      const load = async () => {
        state.loading = true
        emit()
        const [kyber, server, remote] = await Promise.all([readJson('/kybernos-cloud/kyber'), readJson('/kybernos-cloud/server'), readRemote()])
        state.view = derive(kyber, server)
        // The phone link's own answer (kybernos-mobile); null when this DSH has none or it is not running: the strip then says nothing of it.
        state.remote = remote !== null && typeof remote === 'object' && remote.ok === true ? remote : null
        state.loading = false
        state.at = Date.now()
        emit()
        settle()
      }
      // A computer that is being made, woken or put to sleep is read again every few seconds (for about three minutes) until it has settled:
      // « Setting up… » must turn into « Asleep » or « Awake » by itself.
      const TRANSIENT = ['creating', 'resuming', 'suspending']
      let settleTimer = null
      let settleN = 0
      const settle = () => {
        if (settleTimer !== null) { clearTimeout(settleTimer); settleTimer = null }
        const st = state.view !== null && state.view.kind === 'ok' && state.view.home !== null ? state.view.home.state : ''
        if (TRANSIENT.indexOf(st) >= 0 && live() && settleN < 60) {
          settleN += 1
          settleTimer = setTimeout(() => { settleTimer = null; void load() }, 3000)
        } else settleN = 0
      }

      // — pairing —
      // One machine for the two doors: `ch` is 'telegram' (the default) or 'whatsapp'. Telegram's fields are the store's own, WhatsApp's are `state.wa`; the routes differ by one word.
      const slotOf = (ch) => (ch === 'whatsapp' ? state.wa : state)
      const routeOf = (ch) => '/kybernos-cloud/' + (ch === 'whatsapp' ? 'whatsapp' : 'telegram')
      const pairTimers = { telegram: null, whatsapp: null }
      const pairLive = (ch = 'telegram') => { const p = slotOf(ch).pairing; return p !== null && typeof p.id === 'string' && ['waiting', 'scanned'].indexOf(p.state) >= 0 }
      const schedulePairPoll = (ms, ch = 'telegram') => {
        if (pairTimers[ch] !== null) clearTimeout(pairTimers[ch])
        pairTimers[ch] = setTimeout(() => { void pairPoll(ch) }, ms)
      }
      const pairPoll = async (ch = 'telegram') => {
        pairTimers[ch] = null
        const s = slotOf(ch)
        if (!pairLive(ch) || !live()) return
        const id = s.pairing.id
        const r = await readJson(routeOf(ch) + '/pairing/state?id=' + encodeURIComponent(id))
        if (s.pairing === null || s.pairing.id !== id) return
        if (r !== null && r.ok === true) {
          s.pairing = Object.assign({}, s.pairing, { state: r.state, reason: r.reason, sender: r.sender })
          if (r.state === 'done') {
            s.pairing = null
            emit()
            await load()
            return
          }
        } else if (r !== null && r.ok === false && (r.error === 'not_found' || r.error === 'not_connected')) {
          s.pairing = { error: r.error }
        }
        // A code that ran out while the page is open and in view is cancelled and replaced by a new one, `PAIR_RENEWALS` times at most (a code lives 5 minutes, scan-then-Start on a
        // phone can take longer; measured on dev). One that was scanned is never replaced under the person's hand, and a page nobody looks at makes no code.
        if (s.pairing !== null && s.pairing.id === id && s.pairing.state !== 'scanned' && ['waiting', 'expired'].indexOf(s.pairing.state) >= 0) {
          const end = Date.parse(String(s.pairing.expiresAt || ''))
          const lapsed = s.pairing.state === 'expired' || (Number.isFinite(end) && end <= Date.now())
          if (lapsed && document.visibilityState !== 'hidden') {
            if ((s.renewals || 0) < PAIR_RENEWALS) {
              s.renewals = (s.renewals || 0) + 1
              await postJson(routeOf(ch) + '/pairing/cancel', { id })
              await pairStart(ch, true)
              return
            }
            s.pairing = Object.assign({}, s.pairing, { state: 'expired' })
          }
        }
        emit()
        if (pairLive(ch)) schedulePairPoll(document.visibilityState === 'hidden' ? 6000 : 2000, ch)
      }
      /** Whether the page will replace a code that runs out by itself: renewals left, in view, shown. */
      const mayRenew = (ch) => (slotOf(ch).renewals || 0) < PAIR_RENEWALS && document.visibilityState !== 'hidden' && live()
      /** `renew`: a new code made by the page itself (the count of renewals goes on); a person's own press starts the count over. */
      const pairStart = async (ch = 'telegram', renew = false) => {
        const s = slotOf(ch)
        if (s.starting) return
        s.starting = true
        s.pairing = null
        s.showCode = false
        if (renew !== true) s.renewals = 0
        emit()
        const r = await postJson(routeOf(ch) + '/pairing', {})
        s.starting = false
        if (r !== null && r.ok === true && typeof r.id === 'string') {
          s.pairing = { id: r.id, link: r.link, bot: r.bot, number: r.number, qr: r.qr, expiresAt: r.expires_at, startedAt: Date.now(), state: 'waiting', reason: null, sender: '', error: '' }
          schedulePairPoll(2000, ch)
        } else {
          const code = r !== null && typeof r.error === 'string' ? r.error : 'unreachable'
          // The account already has this door linked (another window did it): the state is read again, the card becomes the connected one.
          s.pairing = code === 'already_linked' ? null : { error: code }
          if (code === 'already_linked' || (ch === 'whatsapp' && code === 'not_found')) void load()
        }
        emit()
      }
      const pairCancel = async (ch = 'telegram') => {
        const s = slotOf(ch)
        const id = s.pairing !== null ? s.pairing.id : null
        s.pairing = null
        s.showCode = false
        emit()
        if (typeof id === 'string') await postJson(routeOf(ch) + '/pairing/cancel', { id })
      }

      // — settings, disconnect, computer —
      /** The cloud computer linked to {NAME}: asked of the host, which asks the server; the answer is read again from the server. */
      const setComputer = async (id) => {
        state.computerError = ''
        emit()
        const r = await postJson('/kybernos-cloud/kyby/computer', { computer_id: id === '' ? null : id })
        if (r === null || r.ok !== true) state.computerError = r !== null && (r.error === 'not_found' || r.error === 'unsupported') ? 'err_computer_old' : 'err_computer'
        await load()
      }
      /** « This computer » or the cloud one: remembered by this browser, with no call to any server (the cloud computer itself is chosen with `setComputer`). */
      const setWhere = (w) => {
        state.where = w
        try { window.localStorage.setItem('kybernos-kyber.where', w) } catch (e) { /* no storage: the choice holds until the page is closed */ }
        emit()
      }
      const unlink = async (ch = 'telegram') => {
        const s = slotOf(ch)
        s.confirmDisc = false
        const r = await postJson(routeOf(ch) + '/unlink', { confirm: true })
        s.pairing = null
        if (r !== null && r.ok === true) await load()
        else emit()
      }
      const computerAction = async (verb) => {
        state.busy = verb
        emit()
        const r = await postJson('/kybernos-cloud/computer/' + verb, {})
        state.busy = ''
        if (verb === 'open' && r !== null && r.ok === true && typeof r.url === 'string') { try { window.open(r.url, '_blank', 'noopener,noreferrer') } catch (e) { /* popup refused */ } }
        await load()
        // A wake or a sleep takes a moment to show: one more read, and `settle` follows it from there.
        setTimeout(() => { if (live()) void load() }, 2500)
      }
      const openAccount = async (section) => {
        const r = await postJson('/kybernos-cloud/console/link', { section, open: true })
        if (r !== null && r.ok === true && r.opened !== true && typeof r.url === 'string') { try { window.open(r.url, '_blank', 'noopener,noreferrer') } catch (e) { /* popup refused */ } }
      }
      const upgrade = () => {
        try { if (window.__KB_UPGRADE__ && typeof window.__KB_UPGRADE__.open === 'function') { window.__KB_UPGRADE__.open(); return } } catch (e) { /* the dialog is not there */ }
        void openAccount('plan')
      }
      const telegramStateOf = () => (state.view !== null && state.view.kind === 'ok' ? state.view.telegram.state : null)
      /** Opens Settings › Kybernos Connect (the Kybernos plugin's seam), or null when it is not there. The phone link is there too since 2026-12-08 (« Your devices »), so every row opens it. */
      const pageOpener = () => {
        try {
          const f = window.__KB_SETTINGS_PAGE__
          return typeof f === 'function' ? () => { try { f(['kybernos-kyber']) } catch (e) { /* the person opens Settings by hand */ } } : null
        } catch (e) { return null }
      }
      /** Settings › Servers, the way the footer and the phone link ask for it: a window event the Kybernos Cloud bundle answers. */
      const openServers = () => { try { window.dispatchEvent(new Event('kybernos-cloud:servers')) } catch (e) { /* no window events: nothing opens */ } }
      const whatsappStateOf = () => (state.view !== null && state.view.kind === 'ok' ? state.view.whatsapp.state : null)
      /** A door's switch. On asks for a code, now and not when the strip opens; off cancels a code in flight or, for a connected chat, asks to disconnect. */
      const channelSwitch = (ch) => {
        const st = ch === 'whatsapp' ? whatsappStateOf() : telegramStateOf()
        const s = slotOf(ch)
        if (st === 'linked') { s.confirmDisc = true; emit(); return }
        if (st !== 'unlinked') return
        if (s.starting) return
        if (pairLive(ch)) { void pairCancel(ch); return }
        void pairStart(ch)
      }
      const telegramSwitch = () => channelSwitch('telegram')
      const whatsappSwitch = () => channelSwitch('whatsapp')

      // ═══ the views ═══════════════════════════════════════════════════════════════════════════════════════════════
      const PATHS = {
        kyby: ['m10.586 5.414-5.172 5.172', 'm18.586 13.414-5.172 5.172', 'M6 12h12', 'M10 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', 'M10 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', 'M18 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z', 'M2 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0z'],
        cloud: ['M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z'],
        monitor: ['M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8 21h8', 'M12 17v4'],
        phone: ['M5 4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z', 'M12 18h.01'],
        shield: ['M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z', 'm9 12 2 2 4-4'],
        link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
        ext: ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
        bell: ['M10.268 21a2 2 0 0 0 3.464 0', 'M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326'],
        belloff: ['M10.268 21a2 2 0 0 0 3.464 0', 'M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742', 'm2 2 20 20', 'M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05'],
        chev: ['m9 6 6 6-6 6'], x: ['M6 6l12 12', 'M18 6 6 18'], back: ['M19 12H5', 'm11 6-6 6 6 6'], plus: ['M12 5v14', 'M5 12h14'], check: ['m5 12 5 5L20 7'],
        star: ['M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z'],
      }
      const Ic = (name, size, w) => h('svg', { width: size || 16, height: size || 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: w || 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', style: { flex: 'none' } }, PATHS[name].map((d, i) => h('path', { key: i, d })))
      // The channels' marks: simplified drawings in each service's own colour, so a person recognises them at 18 px. Not the official artwork.
      const BRAND = {
        telegram: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } },
          h('circle', { cx: 12, cy: 12, r: 12, fill: '#229ED9' }),
          h('path', { d: 'm5.6 11.7 11.1-4.3c.5-.2 1 .1.8.9l-1.9 8.9c-.1.6-.5.8-1 .5l-2.9-2.1-1.4 1.4c-.2.2-.3.3-.6.3l.2-3 5.4-4.9c.2-.2 0-.3-.4-.1l-6.7 4.2-2.9-.9c-.6-.2-.6-.6.1-.9z', fill: '#FFFFFF' })),
        whatsapp: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } },
          h('path', { d: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z', fill: '#25D366' }),
          h('path', { d: 'M8.4 7.4c.2-.4.5-.4.7-.4h.5c.2 0 .4 0 .5.4l.7 1.7c.1.2.1.4 0 .5l-.4.6c-.1.1-.2.3 0 .5.4.8 1.5 1.9 2.5 2.4.2.1.4.1.5-.1l.6-.7c.1-.2.3-.2.5-.1l1.6.8c.2.1.4.2.4.4 0 .5-.2 1.1-.7 1.5-.6.5-1.4.6-2.4.3-1.6-.6-3-1.6-4-3.1-.8-1.1-1.4-2.2-1.2-3.5.1-.5.3-.9.7-1.3z', fill: '#FFFFFF' })),
        mail: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } },
          h('circle', { cx: 12, cy: 12, r: 12, fill: '#5B6CF0' }),
          h('rect', { x: 6, y: 8, width: 12, height: 9, rx: 1.5, fill: 'none', stroke: '#FFFFFF', strokeWidth: 1.6 }),
          h('path', { d: 'm6.5 8.8 5.5 4.2 5.5-4.2', fill: 'none', stroke: '#FFFFFF', strokeWidth: 1.6, strokeLinejoin: 'round' })),
        phone: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } },
          h('circle', { cx: 12, cy: 12, r: 12, fill: '#14A3B8' }),
          h('path', { d: 'M9.2 6.5 10.6 9c.2.4.1.8-.2 1.1l-.9.8c.6 1.3 1.6 2.4 3 3l.8-.9c.3-.3.7-.4 1.1-.2l2.5 1.4c.4.2.5.6.4 1l-.5 1.4c-.2.5-.7.8-1.2.7-4.2-.6-7.5-3.9-8.1-8.1-.1-.5.2-1 .7-1.2l1.4-.5c.4-.1.8 0 1 .4z', fill: '#FFFFFF' })),
        // Batch 5 item 4: the devices that open this computer, and Kaby MCP, as tiles of the same grid.
        kabyapp: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } },
          // The Kybernos mark colour, not the theme's accent: a theme with a near-white accent drew a white phone on a white disc (batch 6).
          h('circle', { cx: 12, cy: 12, r: 12, style: { fill: 'var(--dsw-alias-brand-kybernos,#f07a2a)' } }),
          h('rect', { x: 8.2, y: 5.2, width: 7.6, height: 13.6, rx: 1.6, fill: 'none', stroke: '#FFFFFF', strokeWidth: 1.6 }),
          h('path', { d: 'M11 16.3h2', stroke: '#FFFFFF', strokeWidth: 1.6, strokeLinecap: 'round' })),
        browser: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } },
          h('circle', { cx: 12, cy: 12, r: 12, fill: '#6B7280' }),
          h('rect', { x: 5.5, y: 7, width: 13, height: 10, rx: 1.6, fill: 'none', stroke: '#FFFFFF', strokeWidth: 1.6 }),
          h('path', { d: 'M5.5 10h13', stroke: '#FFFFFF', strokeWidth: 1.6 })),
        mcp: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } },
          h('circle', { cx: 12, cy: 12, r: 12, fill: '#8B5CF6' }),
          h('path', { d: 'M9 8.5 5.8 12 9 15.5M15 8.5l3.2 3.5-3.2 3.5M13 7.5l-2 9', fill: 'none', stroke: '#FFFFFF', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' })),
        imessage: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } },
          h('circle', { cx: 12, cy: 12, r: 12, fill: '#34C759' }),
          h('path', { d: 'M12 6.2c-3.5 0-6.3 2.2-6.3 5 0 1.5.8 2.8 2.1 3.7-.1.7-.4 1.4-.9 2 1-.1 1.9-.5 2.6-1 .8.2 1.6.3 2.5.3 3.5 0 6.3-2.2 6.3-5s-2.8-5-6.3-5z', fill: '#FFFFFF' })),
        wechat: (n) => h('svg', { width: n, height: n, viewBox: '0 0 24 24', 'aria-hidden': 'true', style: { flex: 'none' } },
          h('path', { d: 'M9.5 3C5.4 3 2 5.8 2 9.3c0 2 1.1 3.7 2.9 4.9l-.7 2.1 2.5-1.3c.9.3 1.8.4 2.8.4h.5c-.1-.4-.2-.8-.2-1.2 0-3.3 3.1-6 7-6h.4C16.6 5.1 13.4 3 9.5 3z', fill: '#07C160' }),
          h('path', { d: 'M21.9 14.5c0-2.7-2.5-4.9-5.6-4.9s-5.6 2.2-5.6 4.9 2.5 4.9 5.6 4.9c.7 0 1.3-.1 1.9-.3l1.9 1-.5-1.6c1.4-.9 2.3-2.4 2.3-4z', fill: '#07C160' }),
          h('circle', { cx: 7, cy: 8.2, r: 0.9, fill: '#FFFFFF' }), h('circle', { cx: 12, cy: 8.2, r: 0.9, fill: '#FFFFFF' }),
          h('circle', { cx: 14.6, cy: 13.6, r: 0.8, fill: '#FFFFFF' }), h('circle', { cx: 18.1, cy: 13.6, r: 0.8, fill: '#FFFFFF' })),
      }

      const useTick = (ms) => {
        const [n, set] = React.useState(0)
        React.useEffect(() => { const id = setInterval(() => set((x) => x + 1), ms); return () => clearInterval(id) }, [])
        return n
      }
      const Btn = (props) => h(props.href !== undefined ? 'a' : 'button', Object.assign({ className: 'kbky-btn' + (props.primary ? ' pri' : '') + (props.go ? ' go' : '') + (props.big ? ' big' : '') + (props.danger ? ' danger' : ''), 'data-kb': props.kb }, props.href !== undefined ? { href: props.href, target: '_blank', rel: 'noopener noreferrer' } : { type: 'button', disabled: props.disabled === true, onClick: props.onClick }), props.children)
      const Qr = (props) => {
        const q = props.qr
        if (q === null || q === undefined || !Array.isArray(q.modules)) return null
        const n = q.size
        let d = ''
        for (let y = 0; y < n; y += 1) { const row = q.modules[y]; for (let x = 0; x < n; x += 1) { if (row.charCodeAt(x) === 49) d += 'M' + (x + 4) + ' ' + (y + 4) + 'h1v1h-1z' } }
        // A QR code is black on white whatever the theme: a reader needs the contrast, so these two colours are not tokens.
        return h('div', { className: 'kbky-qr' + (props.dim ? ' dim' : ''), 'data-kb': 'kybernos-kyber-qr' },
          h('svg', { viewBox: '0 0 ' + (n + 8) + ' ' + (n + 8), shapeRendering: 'crispEdges', role: 'img', 'aria-label': typeof props.label === 'string' ? props.label : L('s1') },
            h('rect', { width: n + 8, height: n + 8, fill: '#FFFFFF' }), h('path', { d, fill: '#000000' })))
      }

      const HOME_NAME = 'Home'
      /** The « ? How it works » pill every page of the Suite carries (the card is this bundle's help.json); nothing where the Suite does not offer it. */
      /** A switch: a button with a role, a state and a name, so that a keyboard and a screen reader reach it like a checkbox. */
      const Switch = (props) => h('button', { type: 'button', role: 'switch', 'aria-checked': String(props.on === true), 'aria-label': props.label, className: 'kbky-sw' + (props.on ? ' on' : ''), disabled: props.disabled === true, 'data-kb': props.kb, onClick: props.onClick }, h('span', { className: 'kbky-swk' }))
      const Mark = (props) => h('span', { className: 'kbky-mark' }, props.children)
      /** One channel, one row: its mark, its name and where it stands, and what the person can do. */
      const ChanRow = (props) => h('div', { className: 'kbky-crow', 'data-kb': props.kb, 'data-state': props.stateKey },
        props.mark === null ? null : h(Mark, null, props.mark), h('div', { className: 'kbky-ta' }, h('b', null, props.name, props.badge === undefined ? null : h('span', { className: 'kbky-chip kbky-badge' + (props.badgeWarn === true ? ' warn' : '') }, props.badge)), h('span', { className: props.warn ? 'warn' : '' }, props.sub), props.extra === undefined ? null : props.extra), h('div', { className: 'kbky-ra' }, props.right))

      /** One channel's messages, paused or not (golden J.14): its own row, apart from disconnecting. `right` is the switch where this computer holds the setting. */
      const MuteRow = (props) => h(ChanRow, { kb: props.kb, stateKey: props.muted ? 'muted' : 'on', mark: Ic(props.muted ? 'belloff' : 'bell', 20), name: L('muteH', { who: props.who || NAME }), sub: props.sub, warn: props.muted === true, right: props.right })

      /** Why Telegram is off on this server: « switch to a server that has a bot » everywhere but on Kybernos Cloud (the built-in server's name, kybernos-cloud/server-profile.mjs), where it only is not switched on yet. */
      const offWhyOf = (v) => L(v.server.name === 'Kybernos Cloud' ? 'offWhyHere' : 'offWhy')
      /** What Telegram's row says of itself: the connection, or the pairing in flight. */
      const telegramRow = (v) => {
        const tg = v.telegram
        if (tg.state === 'off') return { sub: offWhyOf(v), key: 'off' }
        if (tg.state === 'old') return { sub: L('oldWhy'), key: 'old' }
        if (tg.state === 'linked') return { sub: tg.paused ? L('paused') : tg.blocked ? L('blocked') : L('linked', { name: tg.name }), warn: tg.paused || tg.blocked, key: 'linked' }
        if (state.starting) return { sub: L('preparing'), key: 'starting' }
        const face = pairingFace(state.pairing, Date.now(), mayRenew('telegram'))
        if (face.kind === 'waiting') return { sub: L('tgCode'), key: 'waiting' }
        if (face.kind === 'scanned') return { sub: L('tgWait2'), key: 'scanned' }
        if (face.kind === 'expired') return { sub: L('tgExp'), key: 'expired' }
        if (face.kind === 'declined') return { sub: L(face.reason === 'taken' ? 'tgTak' : face.reason === 'botmade' ? 'tgBot' : 'tgDec'), key: 'declined' }
        if (face.kind === 'error') return face.code === 'not_found' ? { sub: offWhyOf(v), key: 'off' } : (face.code === 'unsupported' ? { sub: L('oldWhy'), key: 'old' } : { sub: L('pe'), key: 'error' })
        return { sub: L('tgNone'), key: 'idle' }
      }

      /** Telegram's row on the Kybernos Connect page: the state, the one switch, the way out of a server that has no bot, the link to the bot. */
      const telegramChanRow = (v) => {
        const tg = v.telegram
        const row = telegramRow(v)
        const on = tg.state === 'linked' || state.starting || pairLive()
        const hasBot = tg.state === 'linked' && typeof tg.botUrl === 'string' && tg.botUrl !== ''
        const bot = hasBot ? h('a', { className: 'kbky-iconlink', href: tg.botUrl, target: '_blank', rel: 'noopener noreferrer', 'data-kb': 'kybernos-kyber-bot', 'aria-label': L('openBot') }, Ic('ext', 15)) : null
        // A bot the person blocked is a broken link: « Reconnect » opens the bot in Telegram, where it is unblocked; « Disconnect » stays, as a link under the sentence.
        const broken = hasBot && tg.blocked === true && tg.paused !== true
        // A pause is said once, on the « messages » row under this one (cloudMute): here the chat stays « connected ».
        const pausedOnly = tg.state === 'linked' && tg.paused === true && tg.blocked !== true
        return h(ChanRow, { kb: 'kybernos-kyber-tg-row', stateKey: row.key, mark: BRAND.telegram(20), name: L('telegram'), sub: broken ? L('discSub', { why: row.sub }) : pausedOnly ? L('linked', { name: tg.name }) : row.sub, warn: row.warn === true && !pausedOnly,
          // No bot here, or a server too old: the way out is on the row, when the registry names another server.
          extra: broken ? h('button', { type: 'button', className: 'kbky-link kbky-unlink', 'data-kb': 'kybernos-kyber-tg-disconnect', onClick: telegramSwitch }, L('unlinkBtn'))
            : (row.key === 'off' || row.key === 'old') && v.server.canSwitch === true ? h(Btn, { kb: 'kybernos-kyber-tg-switch-server', onClick: openServers }, L('switchServer')) : undefined,
          right: broken ? h('a', { className: 'kbky-reconnect', href: tg.botUrl, target: '_blank', rel: 'noopener noreferrer', 'data-kb': 'kybernos-kyber-tg-reconnect' }, L('reconnect'))
            // Connected: disconnecting is its own, named button (J.14); the switch only ever turns a door on.
            : tg.state === 'linked' ? h(React.Fragment, null, bot, h(Btn, { kb: 'kybernos-kyber-tg-disconnect-btn', onClick: telegramSwitch }, L('unlinkBtn')))
              : h(React.Fragment, null, bot, h(Switch, { on, disabled: tg.state === 'off' || tg.state === 'old', label: L('telegram'), kb: 'kybernos-kyber-tg-switch', onClick: telegramSwitch })) })
      }

      /** What WhatsApp's row says of itself: not offered, no bridge open, the connection, or the pairing in flight (the same sentences as Telegram's where they are not about the app). */
      const whatsappRow = (v) => {
        const w = v.whatsapp
        if (w.state === 'off') return { sub: L('waOff'), key: 'off' }
        if (w.state === 'closed') return { sub: L('waClosed'), key: 'closed' }
        if (w.state === 'linked' && w.broken === true) return { sub: L('waClosed'), warn: true, key: 'linked' }
        if (w.state === 'linked') return { sub: w.paused ? L('waPaused') : L('waLinked', { name: w.name }), warn: w.paused, key: 'linked' }
        if (state.wa.starting) return { sub: L('preparing'), key: 'starting' }
        const face = pairingFace(state.wa.pairing, Date.now(), mayRenew('whatsapp'))
        if (face.kind === 'waiting') return { sub: L('tgCode'), key: 'waiting' }
        if (face.kind === 'scanned') return { sub: L('waWait2'), key: 'scanned' }
        if (face.kind === 'expired') return { sub: L('tgExp'), key: 'expired' }
        if (face.kind === 'declined') return { sub: L(face.reason === 'taken' ? 'tgTak' : 'waDec'), key: 'declined' }
        if (face.kind === 'error') return face.code === 'not_found' ? { sub: L('waClosed'), key: 'closed' } : { sub: L('pe'), key: 'error' }
        return { sub: L('tgNone'), key: 'idle' }
      }
      /** WhatsApp's row on the Kybernos Connect page: the beta badge, the state, the one switch (greyed while it cannot be turned on). */
      const whatsappChanRow = (v) => {
        const w = v.whatsapp
        const row = whatsappRow(v)
        const on = w.state === 'linked' || state.wa.starting || pairLive('whatsapp')
        const pausedOnly = w.state === 'linked' && w.paused === true && w.broken !== true
        return h(ChanRow, { key: 'whatsapp', kb: 'kybernos-kyber-chan-whatsapp', stateKey: row.key, mark: BRAND.whatsapp(20), name: 'WhatsApp', sub: L('beta') + ' · ' + (pausedOnly ? L('waLinked', { name: w.name }) : row.sub), warn: row.warn === true && !pausedOnly,
          right: w.state === 'linked' ? h(Btn, { kb: 'kybernos-kyber-wa-disconnect-btn', onClick: whatsappSwitch }, L('unlinkBtn'))
            : h(Switch, { on, disabled: w.state === 'off' || w.state === 'closed', label: 'WhatsApp', kb: 'kybernos-kyber-whatsapp-switch', onClick: whatsappSwitch }) })
      }

      /**
       * Kybernos Connect, « on this computer »: the person's connections to messaging apps (several Telegram bots, several WhatsApp numbers), answered by THIS computer with no
       * account and no server. One flat list, and the chosen one in the side panel, where who answers is picked too.
       * It reads and writes `/kybernos-kyber/local/connections` (this bundle's host); a token goes in once and never comes back to the page.
       */
      const LC_ROUTE = '/kybernos-kyber/local/connections'
      const OWN_TOKEN = /^[0-9]{5,12}:[A-Za-z0-9_-]{30,50}$/
      /** The token inside whatever was pasted: BotFather's whole answer, or the token alone (a one-line field would glue its lines together, so a paste is read before it). */
      const ownTokenIn = (text) => { const m = /(?:^|[^0-9A-Za-z_-])([0-9]{5,12}:[A-Za-z0-9_-]{30,50})(?![A-Za-z0-9_-])/.exec(String(text || '')); return m === null ? '' : m[1] }
      const LC_MOVING = ['starting', 'installing', 'qr', 'waiting_owner']
      /** The app a connection lives in, as a word (the search, the groups, the detail's second line). */
      const lcKindWord = (kind) => (kind === 'telegram' ? 'Telegram' : kind === 'whatsapp' ? 'WhatsApp' : '')
      /** What a connection is called: its bot or its number once linked, « new … » before. */
      const lcName = (c) => (typeof c.label === 'string' ? c.label : c.state === 'off' && typeof c.was === 'string' && c.was !== '' ? c.was : c.kind === 'telegram' ? (typeof c.bot === 'string' && c.bot !== '' ? '@' + c.bot : L('lcNewTg')) : (typeof c.me === 'string' && c.me !== '' ? c.me : L('lcNewWa')))
      /** Kaby's messages paused there: this computer's switch, or the account door's own pause. */
      const lcMuted = (c) => c.muted === true
      /** Where it stands, in one line. */
      const lcSub = (c) => {
        if (c.cloud === true) return c.sub
        if (c.kind === 'telegram') {
          if (c.state === 'off') return L('lcToSet')
          if (c.state === 'starting') return L('ownStarting')
          if (c.state === 'waiting_owner') return L('ownWaiting', { bot: c.bot || '…' })
          if (c.state === 'ready') return L('ownReady', { bot: c.bot || '…', owner: typeof c.owner === 'string' && c.owner !== '' ? c.owner : L('ownYou') })
          return L(c.error === 'token_refused' ? 'ownRefused' : c.error === 'conflict' ? 'ownConflict' : 'ownNet')
        }
        const me = typeof c.me === 'string' ? c.me : ''
        if (c.state === 'off') return L('lcToSet')
        if (c.state === 'installing') return L('owaInstalling')
        if (c.state === 'starting') return L('owaStarting')
        if (c.state === 'qr') return L('owaQr')
        if (c.state === 'waiting_owner') return L('owaWaiting', { me })
        if (c.state === 'ready') return L('owaReady', { me })
        return S['owaErr_' + c.error] !== undefined ? L('owaErr_' + c.error) : L('owaErr_other')
      }
      const lcAgent = (c) => (c.agentGone === true ? NAME : typeof c.agentName === 'string' && c.agentName !== '' ? c.agentName : (c.agent === 'kaby' || typeof c.agent !== 'string' ? NAME : c.agent))
      const lcPost = async (body) => {
        try {
          const r = await fetch(LC_ROUTE, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
          const j = await r.json().catch(() => null)
          return j !== null && typeof j === 'object' ? j : { ok: false, error: 'unreachable' }
        } catch (e) { return { ok: false, error: 'unreachable' } }
      }

      /** The settings of one Telegram bot: BotFather a click or a scan away, a paste that links by itself, then the bot itself a tap away. */
      const lcTelegram = (c, ui) => {
        const father = typeof c.father === 'string' ? c.father : 'https://t.me/BotFather'
        const pasted = (e) => {
          const raw = e.clipboardData !== undefined && e.clipboardData !== null ? e.clipboardData.getData('text') : ''
          const t = ownTokenIn(raw)
          if (t === '') return
          e.preventDefault()
          ui.setToken(t)
          if (!ui.busy) void ui.link(t)
        }
        const typed = (e) => { const v = e.target.value; ui.setToken(v); if (!ui.busy && OWN_TOKEN.test(v.trim())) void ui.link(v) }
        if (c.state === 'off' || (c.state === 'error' && c.error === 'token_refused')) {
          return h('div', { className: 'kbky-lcbody', 'data-kb': 'kybernos-kyber-lc-tg-setup' },
            c.state === 'error' ? h('p', { className: 'kbky-warn' }, lcSub(c)) : null,
            h('div', { className: 'kbky-owaqr kbky-ownqr' },
              h('div', { className: 'kbky-ownqrbox' }, h(Qr, { qr: c.fatherQr, label: L('ownFather') }), h('p', { className: 'kbky-note' }, L('ownScan'))),
              h('div', { className: 'kbky-ownsteps' },
                h('ol', { className: 'kbky-steps' }, h('li', null, L('ownS1')), h('li', null, L('ownS2')), h('li', null, L('ownS3'))),
                h('div', { className: 'kbky-actions' }, h(Btn, { kb: 'kybernos-kyber-own-father', primary: true, href: father }, L('ownFather'))))),
            h('form', { className: 'kbky-ownform', onSubmit: (e) => { e.preventDefault(); void ui.link() } },
              h('input', { className: 'kbky-input', type: 'password', autoComplete: 'off', spellCheck: false, value: ui.token, placeholder: L('ownPh'), 'aria-label': L('ownPh'), 'data-kb': 'kybernos-kyber-own-token', disabled: ui.busy, onPaste: pasted, onChange: typed }),
              h(Btn, { kb: 'kybernos-kyber-own-link', disabled: ui.busy || ui.token.trim() === '', onClick: () => { void ui.link() } }, L('ownLink'))),
            ui.busy ? h('p', { className: 'kbky-note', role: 'status', 'data-kb': 'kybernos-kyber-own-checking' }, L('ownChecking')) : null,
            h('p', { className: 'kbky-note' }, L('ownKeep')))
        }
        if (c.state === 'waiting_owner' && typeof c.botUrl === 'string') {
          return h('div', { className: 'kbky-lcbody', 'data-kb': 'kybernos-kyber-own-start' },
            h('div', { className: 'kbky-owaqr kbky-ownqr' },
              h('div', { className: 'kbky-ownqrbox' }, h(Qr, { qr: c.botQr, label: L('ownOpenBot', { bot: c.bot }) }), h('p', { className: 'kbky-note' }, L('ownScan'))),
              h('div', { className: 'kbky-ownsteps' },
                h('p', { className: 'kbky-line' }, L('ownLast')),
                h('div', { className: 'kbky-actions' }, h(Btn, { kb: 'kybernos-kyber-own-open', primary: true, href: c.botUrl }, L('ownOpenBot', { bot: c.bot }))))))
        }
        return h('div', { className: 'kbky-lcbody' }, h('p', { className: c.state === 'error' ? 'kbky-warn' : 'kbky-line' }, lcSub(c)))
      }
      /** The settings of one WhatsApp number: the warning and the link, the code to scan, the code to send, then who it answers. */
      const lcWhatsApp = (c, ui) => {
        const me = typeof c.me === 'string' ? c.me : ''
        if (c.state === 'off') {
          return h('div', { className: 'kbky-lcbody', 'data-kb': 'kybernos-kyber-owa-panel' },
            h('p', { className: 'kbky-err', role: 'note' }, L('owaWarn')),
            h('p', { className: 'kbky-line' }, L('owaWhat')),
            h('div', { className: 'kbky-actions' }, h(Btn, { kb: 'kybernos-kyber-owa-go', primary: true, disabled: ui.busy, onClick: () => { void ui.act({ on: true }) } }, L('owaGo'))))
        }
        if (c.state === 'qr' && c.qr !== null && c.qr !== undefined) {
          return h('div', { className: 'kbky-lcbody', 'data-kb': 'kybernos-kyber-owa-qr' },
            h('div', { className: 'kbky-owaqr' }, h(Qr, { qr: c.qr }), h('ol', { className: 'kbky-steps' }, h('li', null, L('owaQ1')), h('li', null, L('owaQ2')), h('li', null, L('owaQ3')))),
            h('p', { className: 'kbky-note' }, L('owaWarn')))
        }
        if (c.state === 'waiting_owner' && typeof c.code === 'string') {
          return h('div', { className: 'kbky-lcbody', 'data-kb': 'kybernos-kyber-owa-code' },
            h('p', { className: 'kbky-line' }, L('owaWaiting', { me })),
            h('p', { className: 'kbky-owacode', 'data-kb': 'kybernos-kyber-owa-code-value' }, c.code),
            h('p', { className: 'kbky-note' }, L('owaStrangers')))
        }
        return h('div', { className: 'kbky-lcbody' }, h('p', { className: c.state === 'error' ? 'kbky-warn' : 'kbky-line' }, lcSub(c)),
          c.state === 'ready' ? h('p', { className: 'kbky-note' }, L('owaStrangers')) : null,
          c.state === 'error' ? h('div', { className: 'kbky-actions' }, h(Btn, { kb: 'kybernos-kyber-owa-go', primary: true, disabled: ui.busy, onClick: () => { void ui.act({ on: true }) } }, L('lcRetry'))) : null)
      }

      // ═══ Kybernos Connect's dashboard and list: pure, tested without a browser ═══════════════════════════════════
      const LC_KINDS = ['telegram', 'whatsapp']
      const LC_COLOR = { telegram: '#229ED9', whatsapp: '#25D366' }
      const lcDay = (t) => new Date(t).toISOString().slice(0, 10)
      /** The chart's buckets: the last 7 days, or the last 4 weeks (7 days each, the newest ending today). Each one: its label, its counts by kind, its total. */
      const lcSeries = (list, period, now) => {
        const span = period === 'm' ? 7 : 1
        const n = period === 'm' ? 4 : 7
        const names = L('lcDays').split(',')
        const out = []
        for (let b = n - 1; b >= 0; b--) {
          const parts = { telegram: 0, whatsapp: 0 }
          const days = []
          for (let k = 0; k < span; k++) days.push(lcDay(now - (b * span + k) * 86400000))
          for (const c of list) {
            const counts = asObj(c.counts) || {}
            for (const d of days) { const v = counts[d]; if (Number.isInteger(v) && v > 0 && parts[c.kind] !== undefined) parts[c.kind] += v }
          }
          const first = days[days.length - 1]
          const total = parts.telegram + parts.whatsapp
          const label = period === 'm' ? L('lcWeek', { n: String(n - b) }) : names[new Date(now - b * 86400000).getUTCDay()]
          const long = period === 'm' ? L('lcWeekLong', { d: first.slice(8, 10) + '/' + first.slice(5, 7) }) : label + ' ' + days[0].slice(8, 10) + '/' + days[0].slice(5, 7)
          out.push({ label, long, parts, total })
        }
        return out
      }
      /** Who answered how much over the period, biggest first (connections with nothing counted are left out). */
      const lcByAgent = (list, period, now) => {
        const span = period === 'm' ? 28 : 7
        const days = new Set()
        for (let k = 0; k < span; k++) days.add(lcDay(now - k * 86400000))
        const by = new Map()
        for (const c of list) {
          const counts = asObj(c.counts) || {}
          let n = 0
          for (const [d, v] of Object.entries(counts)) if (days.has(d) && Number.isInteger(v) && v > 0) n += v
          if (n > 0) { const a = lcAgent(c); by.set(a, (by.get(a) || 0) + n) }
        }
        return [...by.entries()].map(([name, n]) => ({ name, n })).sort((x, y) => y.n - x.n)
      }
      /** The rows the list shows: the chosen kind (or those to set up), whose name, number or agent holds the search. */
      const lcMatch = (c, filter) => filter === 'all' || (filter === 'todo' ? c.state !== 'ready' : c.kind === filter)
      const lcFilter = (list, filter, query) => {
        const q = String(query || '').trim().toLowerCase()
        return list.filter((c) => lcMatch(c, filter) && (q === '' || (lcName(c) + ' ' + lcAgent(c) + ' ' + lcKindWord(c.kind)).toLowerCase().includes(q)))
      }

      /** « Activity », folded: the messages answered by day (or week) stacked by app with the numbers under the pointer, who answered them, and where the connections stand. */
      const LcDash = ({ list, ok, todo, agents }) => {
        const [period, setPeriod] = React.useState('w')
        const [hover, setHover] = React.useState(-1)
        const [agentHover, setAgentHover] = React.useState(-1)
        const now = Date.now()
        const series = lcSeries(list, period, now)
        const total = series.reduce((a, b) => a + b.total, 0)
        const peak = Math.max(1, ...series.map((b) => b.total))
        const today = series[series.length - 1]
        const by = lcByAgent(list, period, now)
        const week = period === 'w' ? series : lcSeries(list, 'w', now)
        const n7 = week.reduce((x, y) => x + y.total, 0)
        return h('details', { className: 'kbky-fold', 'data-kb': 'kybernos-kyber-lc-dash' },
          h('summary', null, h('b', null, L('lcActivity')), h('span', { 'data-kb': 'kybernos-kyber-lc-tile-msgs' }, n7 === 0 ? L('lcNoMsg') : L('lcSum', { n: n7, t: week[6].total })), Ic('chev', 16)),
          h('div', { className: 'kbky-foldb' },
            h('p', { className: 'kbky-line' }, h('span', { 'data-kb': 'kybernos-kyber-lc-tile-conn' }, L('lcTileConnSub', { ok: String(ok), todo: String(todo) })), agents.length === 0 ? null : h('span', { 'data-kb': 'kybernos-kyber-lc-tile-agents' }, ' · ' + L('lcTileAgents', { who: agents.join(', ') }))),
            h('div', { className: 'kbky-lcmsghead' },
              h('span', { className: 'kbky-lcperiods', role: 'group', 'aria-label': L('lcPeriod') },
                [['w', 'lcTileMsgs7'], ['m', 'lcTileMsgs28']].map(([id, key]) => h('button', { key: id, type: 'button', className: 'kbky-lcchipbtn' + (period === id ? ' on' : ''), 'aria-pressed': period === id ? 'true' : 'false', 'data-kb': 'kybernos-kyber-lc-period-' + id, onClick: () => { setPeriod(id); setHover(-1) } }, L(key)))),
              h('span', { className: 'kbky-lclegend' }, LC_KINDS.map((k) => h('span', { key: k }, h('i', { style: { background: LC_COLOR[k] } }), lcKindWord(k))))),
                total === 0 ? h('p', { className: 'kbky-line', 'data-kb': 'kybernos-kyber-lc-nomsg' }, L('lcNoMsg'))
                  : h('div', { className: 'kbky-lcbars', key: period, onMouseLeave: () => setHover(-1), 'aria-label': L('lcChart') },
                    series.map((b, i) => h('div', { key: i, className: 'kbky-lcbar' + (hover >= 0 && hover !== i ? ' dim' : ''), tabIndex: 0, role: 'img', 'aria-label': b.long + ' : ' + L('lcTotal', { n: String(b.total) }), 'data-kb': 'kybernos-kyber-lc-bar', onMouseEnter: () => setHover(i), onFocus: () => setHover(i), onBlur: () => setHover(-1) },
                      b.total === 0 ? h('span', { className: 'kbky-lcbar0' }) : LC_KINDS.map((k, j) => b.parts[k] > 0 ? h('span', { key: k, style: { height: Math.max(2, Math.round(b.parts[k] / peak * 70)) + 'px', background: LC_COLOR[k], animationDelay: (i * 40 + j * 25) + 'ms' } }) : null),
                      hover === i ? h('div', { className: 'kbky-lctip', role: 'tooltip', 'data-kb': 'kybernos-kyber-lc-tip' },
                        h('span', { className: 'kbky-lctiprow' }, h('b', null, b.long), h('b', null, String(b.total))),
                        LC_KINDS.map((k) => h('span', { key: k, className: 'kbky-lctiprow' }, h('span', null, h('i', { style: { background: LC_COLOR[k] } }), lcKindWord(k)), h('span', null, String(b.parts[k]))))) : null,
                  h('span', { className: 'kbky-lcaxis' }, b.label)))),
            by.length > 0 ? h('div', { className: 'kbky-lcagents', 'data-kb': 'kybernos-kyber-lc-agents' }, h('b', null, L('lcByAgent')),
              by.map((a, i) => { const pct = Math.round(a.n / total * 100); return h('div', { key: a.name, className: 'kbky-lcagentrow' + (agentHover === i ? ' on' : ''), onMouseEnter: () => setAgentHover(i), onMouseLeave: () => setAgentHover(-1) },
                h('span', { className: 'kbky-lcagentname' }, a.name), h('span', { className: 'kbky-lcagentbar' }, h('i', { style: { width: pct + '%' } })), h('span', { className: 'kbky-lcagentn' }, agentHover === i ? pct + ' %' : String(a.n))) })) : null))
      }

      /** The two doors of the Kybernos account (the shared Telegram bot and Kaby's WhatsApp number) as rows of the same list, when the account answered. */
      const cloudConns = (v) => {
        if (v === null || v === undefined || v.kind !== 'ok') return []
        const tg = telegramRow(v)
        const wa = whatsappRow(v)
        const st = (linked, key) => (linked ? 'ready' : key === 'declined' || key === 'expired' ? 'waiting_owner' : key === 'idle' || key === 'off' || key === 'old' || key === 'closed' ? 'off' : key === 'error' ? 'error' : 'waiting_owner')
        return [
          { id: 'k-telegram', kind: 'telegram', cloud: true, agent: 'kaby', label: L('lcKabyTg'), sub: tg.sub, state: st(v.telegram.state === 'linked', tg.key), muted: v.telegram.state === 'linked' && v.telegram.paused === true, ...(v.telegram.state === 'linked' && v.telegram.blocked === true ? { status: ['err', L('lcBlocked')] } : {}) },
          { id: 'k-whatsapp', kind: 'whatsapp', cloud: true, agent: 'kaby', label: L('lcKabyWa'), sub: wa.sub, state: st(v.whatsapp.state === 'linked', wa.key), muted: v.whatsapp.state === 'linked' && v.whatsapp.paused === true, ...(v.whatsapp.state === 'linked' && v.whatsapp.broken === true ? { status: ['off', L('lcOffline')] } : {}) },
        ]
      }

      /** The pause of an account door: kept by the server, set from the chat itself (/pause, /resume), so the row says where it stands and how, with the chat a click away. */
      const cloudMute = (v, kind) => {
        const d = v === null || v === undefined || v.kind !== 'ok' ? null : (kind === 'telegram' ? v.telegram : v.whatsapp)
        if (d === null || d.state !== 'linked') return null
        const wa = kind === 'whatsapp'
        const url = !wa && typeof d.botUrl === 'string' && d.botUrl !== '' ? d.botUrl : ''
        return h(MuteRow, { kb: 'kybernos-kyber-' + (wa ? 'wa' : 'tg') + '-mute', muted: d.paused === true, sub: L(wa ? (d.paused ? 'muteCloudWaOff' : 'muteCloudWaOn') : (d.paused ? 'muteCloudOff' : 'muteCloudOn')),
          right: url === '' ? null : h(Btn, { kb: 'kybernos-kyber-tg-mute-open', href: url }, L('muteOpen')) })
      }

      /** kybernos-mobile's cards (the phone link, the other browsers), and Kaby MCP's Settings page (kybernos-door), read at render time; null when not loaded. */
      const remoteUi = () => { try { const u = window.__KB_REMOTE_UI__; return u !== undefined && u !== null && typeof u === 'object' ? u : null } catch (e) { return null } }
      let slotsRef = null
      const doorPage = () => {
        try {
          if (slotsRef === null) return null
          for (const en of (slotsRef.entriesOfSlot('settings.section') || [])) if (en !== null && en !== undefined && en.options !== undefined && en.options !== null && en.options.id === 'kybernos-door' && typeof en.component === 'function') return en.component
        } catch (e) { /* no slots: no tile */ }
        return null
      }
      // ═══ Kybernos Connect: one list of connections, and a side panel for everything else (owner's mock-up v3, 2026-12-23) ═══
      // The page's own state lives in the store, so that another page can open a panel here (`connectSeam.add`).
      const lc0 = () => ({ panel: '', via: '', from: '', busy: false, err: '', said: '', token: '', confirm: false, who: false, pick: '', query: '', filter: 'all', all: false, fresh: '' })
      state.lc = Object.assign({ list: null, agents: [], doorAt: null }, lc0())
      const lcSet = (o) => { Object.assign(state.lc, o); emit() }
      /** Opens a panel; what was being typed or asked in the previous one is dropped. `via` is where « back » goes. */
      const lcOpen = (panel, o) => lcSet(Object.assign({ panel, via: '', err: '', said: '', token: '', confirm: false, who: false, pick: '', fresh: '' }, panel === '' ? { from: '' } : {}, o))
      const lcTake = (j) => { if (j === null || typeof j !== 'object' || j.ok !== true || !Array.isArray(j.list)) return false; state.lc.list = j.list; if (Array.isArray(j.agents)) state.lc.agents = j.agents; emit(); return true }
      const lcRead = async () => { lcTake(await readJson(LC_ROUTE)) }
      const LC_ERR = { token_refused: 'ownRefused', bad_token: 'ownBad', already_linked: 'lcTwin', too_many: 'lcTooMany' }
      const lcAct = async (body) => {
        lcSet({ busy: true, err: '', said: '' })
        const j = await lcPost(body)
        state.lc.busy = false
        if (lcTake(j)) return j
        lcSet({ err: LC_ERR[j.error] || 'ownErr' })
        void lcRead()
        return j
      }
      /** Never linked: added, then left. They are not connections yet, so they are one line above the list and the next « bot of yours » takes one back. */
      const lcDraft = (c) => c.state === 'off' && !(typeof c.was === 'string' && c.was !== '')
      const lcAdd = async (kind) => {
        const { from, list } = state.lc
        const old = (list || []).find((c) => c.kind === kind && lcDraft(c))
        let id = old === undefined ? '' : old.id
        if (id === '') { const j = await lcAct({ add: kind }); if (j.ok !== true) return; id = j.id }
        // Added from an agent's own page: it is that agent's from the start, whatever step the person stops at.
        if (from !== '' && from !== 'kaby') await lcAct({ id, agent: from })
        lcOpen(id, { via: kind === 'telegram' ? 'tg' : 'wa', fresh: id })
      }
      const lcRemove = async (ids) => { for (const id of ids) { const j = await lcAct({ id, remove: true }); if (j.ok !== true) return } lcOpen('') }
      const lcSayWho = async (c) => {
        const pick = state.lc.pick === '' ? (c.agentGone === true ? 'kaby' : c.agent) : state.lc.pick
        if (pick !== c.agent) { const j = await lcAct({ id: c.id, agent: pick }); if (j.ok !== true) return }
        lcSet({ who: false, pick: '', fresh: '', said: L('lcSaidWho', { who: lcAgentName(pick) }) })
      }
      const lcAgentName = (id) => { if (id === 'kaby') return NAME; const a = state.lc.agents.find((x) => x.id === id); return a === undefined ? id : a.name }

      /** Where a row stands, as the list says it: a tone and one or two words. */
      const lcStatus = (c) => {
        if (c.status !== undefined) return c.status
        if (c.state === 'ready') return lcMuted(c) ? ['wait', L('mutePaused')] : ['ok', L('lcLinked')]
        if (c.state === 'off') return ['off', L(lcDraft(c) ? 'lcToSet' : 'lcCut')]
        if (c.state === 'error') return c.error === 'token_refused' || c.error === 'logged_out' ? ['err', L('lcCut')] : c.error === 'network' ? ['off', L('lcOffline')] : ['err', L('lcProblem')]
        return ['wait', L('lcToSet')]
      }
      const Status = ({ of }) => { const [tone, word] = lcStatus(of); return h('span', { className: 'kbky-st ' + tone }, h('i', { 'aria-hidden': 'true' }), word) }

      /** The phones linked to this computer, as one row; none, no row (they are added from « New connection »). */
      const phoneRow = () => {
        const r = state.remote
        const u = remoteUi()
        if (r === null || u === null || typeof u.Phone !== 'function' || !Array.isArray(r.devices) || r.devices.length === 0) return []
        const status = r.enabled === false ? ['off', L('lcOffWord')] : r.entitled === false && r.connected !== false ? ['wait', L('lcNotInPlan')] : r.devices.some((d) => d.online === true) ? ['ok', L('lcLinked')] : ['off', L('lcOffline')]
        return [{ id: 'app', kind: 'app', agent: 'kaby', state: 'ready', label: L('lcAppRow', { NAME }), sub: L('lcAppRowSub'), status }]
      }
      /** The door for other assistants, once one of them has called. */
      const doorRow = () => (Number.isFinite(state.lc.doorAt) && doorPage() !== null ? [{ id: 'mcp', kind: 'mcp', agent: 'kaby', state: 'ready', label: L('lcMcp', { NAME }), sub: L('lcMcpRowSub', { NAME }), status: ['ok', L('lcLinked')] }] : [])
      /** Every row of the list: the account's two doors, this computer's bots and numbers, the phones, the other assistants. */
      const lcRows = (v) => cloudConns(v).filter((c) => c.state !== 'off').concat((state.lc.list || []).filter((c) => !lcDraft(c)), phoneRow(), doorRow())
      const lcRowSub = (c) => (c.cloud === true ? (c.kind === 'whatsapp' ? L('beta') + ' · ' : '') + (c.state === 'ready' ? L('lcEven') : c.sub) : typeof c.sub === 'string' ? c.sub
        : (c.kind === 'whatsapp' ? L('beta') + ' · ' : '') + (c.state === 'ready' ? L('lcWhileOn') : c.state === 'off' ? L('lcCutSub') : lcSub(c)))

      /** An agent's round mark: its initial on its own colour; {NAME} in the Kybernos orange. */
      const Av = ({ id, name, size }) => {
        const a = state.lc.agents.find((x) => x.id === id)
        return h('span', { className: 'kbky-who-av', 'aria-hidden': 'true', style: Object.assign({ width: size || 26, height: size || 26 }, id === 'kaby' ? {} : { background: 'color-mix(in srgb,' + (a !== undefined && a.color ? a.color : '#5059d6') + ' 72%,#000)' }) }, String(name).trim().slice(0, 1).toUpperCase())
      }

      /** « Who answers here? »: {NAME}, then the agents and teams of Agent Team. One at a time. */
      const WhoRadios = ({ c }) => {
        const cur = state.lc.pick !== '' ? state.lc.pick : c.agentGone === true ? 'kaby' : c.agent
        const all = [{ id: 'kaby', name: NAME, sub: L('lcKabySub') }].concat(state.lc.agents.map((a) => ({ id: a.id, name: a.name, sub: a.members > 1 ? L('lcTeamOf', { n: a.members }) : L('lcOneAgent') })))
        return h('div', { className: 'kbky-pick' },
          h('div', { className: 'kbky-radios', role: 'radiogroup', 'aria-label': L('lcWhoQ'), 'data-kb': 'kybernos-kyber-lc-who' },
            all.map((a) => h('button', { key: a.id, type: 'button', role: 'radio', 'aria-checked': String(a.id === cur), className: 'kbky-radio', 'data-kb': 'kybernos-kyber-lc-who-' + a.id, onClick: () => lcSet({ pick: a.id }) },
              h(Av, { id: a.id, name: a.name }), h('span', { className: 'kbky-ta' }, h('b', null, a.name), h('span', null, a.sub)), h('span', { className: 'kbky-dot', 'aria-hidden': 'true' })))),
          all.length === 1 ? h('p', { className: 'kbky-line' }, L('lcNoTeams')) : null)
      }

      /** The steps of a link, as a thin bar: which one this is. */
      const Steps = ({ n, of }) => h('div', { className: 'kbky-prog', role: 'img', 'aria-label': L('lcStep', { n, of }), 'data-kb': 'kybernos-kyber-lc-steps' }, Array.from({ length: of }, (_, i) => h('i', { key: i, className: i < n ? 'on' : '' })))
      const lcStepOf = (c) => (c.kind === 'telegram' ? (c.state === 'ready' ? 3 : c.state === 'waiting_owner' ? 2 : 1) : (c.state === 'ready' ? 4 : c.state === 'waiting_owner' ? 3 : c.state === 'qr' ? 2 : 1))
      const lcError = () => (state.lc.err === '' ? null : h('p', { className: 'kbky-err', role: 'alert', 'data-kb': 'kybernos-kyber-own-error' }, L(state.lc.err)))
      const Said = () => (state.lc.said === '' ? null : h('p', { className: 'kbky-said', role: 'status', 'data-kb': 'kybernos-kyber-lc-said' }, Ic('check', 16), state.lc.said))
      const PanelTop = ({ c, title, sub }) => h('div', { className: 'kbky-lctop' }, BRAND[c.kind === 'app' ? 'kabyapp' : c.kind](44),
        h('span', { className: 'kbky-lctext' }, h('span', { className: 'kbky-lctitle' }, title), h('span', { className: 'kbky-lcsub' }, sub)), h(Status, { of: c }))

      /** One of this computer's bots or numbers: the steps of its link, then its messages, who answers, where it runs, and the way out. */
      const LocalPanel = ({ c }) => {
        const s = state.lc
        const who = lcAgent(c)
        const fresh = s.fresh === c.id
        const act = (body) => lcAct(Object.assign({ id: c.id }, body))
        const ui = {
          busy: s.busy, token: s.token, setToken: (t) => lcSet({ token: t, err: '' }), act,
          link: async (given) => {
            const t = (typeof given === 'string' ? given : state.lc.token).trim()
            if (!OWN_TOKEN.test(t)) { lcSet({ err: 'ownBad' }); return }
            const j = await act({ token: t })
            lcSet({ token: '' })
            return j
          },
        }
        const top = h(PanelTop, { c, title: lcName(c), sub: (c.kind === 'telegram' ? 'Telegram' : 'WhatsApp · ' + L('beta')) + ' · ' + L('lcHere') })
        const wrap = (...kids) => h('section', { className: 'kbky-lcdetail', 'data-kb': 'kybernos-kyber-lc-detail', 'data-state': c.state, 'aria-label': lcName(c) }, top, ...kids)
        const total = (c.kind === 'telegram' ? 2 : 3) + (fresh ? 1 : 0)
        if (s.who || (fresh && c.state === 'ready')) {
          return wrap(fresh ? h(Steps, { n: total, of: total }) : null, h('h3', { className: 'kbky-steph' }, L('lcWhoQ')), h('p', { className: 'kbky-line' }, L('lcWhoSub')), h(WhoRadios, { c }), lcError(),
            h('div', { className: 'kbky-actions' }, h(Btn, { kb: 'kybernos-kyber-lc-who-save', go: true, disabled: s.busy, onClick: () => { void lcSayWho(c) } }, L(fresh ? 'lcFinish' : 'lcSave')),
              fresh ? null : h(Btn, { kb: 'kybernos-kyber-lc-who-cancel', onClick: () => lcSet({ who: false, pick: '' }) }, L('cancel'))))
        }
        const linked = c.state === 'ready' || (c.state === 'error' && c.error !== 'token_refused')
        const moving = !linked
        return wrap(moving ? h(Steps, { n: Math.min(lcStepOf(c), total), of: total }) : null, h(Said),
          c.kind === 'telegram' ? lcTelegram(c, ui) : lcWhatsApp(c, ui),
          lcError(),
          // While it is being linked for the first time nothing else is asked: who answers is the last step.
          fresh ? null : h('div', { className: 'kbky-chlist kbky-collist' },
            c.state === 'ready' || c.muted === true ? h(MuteRow, { kb: 'kybernos-kyber-lc-mute', muted: c.muted === true, who, sub: L(c.muted === true ? 'muteOff' : 'muteOn', { who }),
              right: h(Switch, { on: c.muted !== true, disabled: s.busy, label: L('muteH', { who }), kb: 'kybernos-kyber-lc-mute-switch', onClick: () => { void act({ muted: c.muted !== true }) } }) }) : null,
            h(ChanRow, { kb: 'kybernos-kyber-lc-agent', stateKey: c.agentGone === true ? 'gone' : 'on', mark: null, name: L('lcAnswers', { who }), warn: c.agentGone === true, sub: L(c.agentGone === true ? 'lcGone' : who === NAME ? 'lcAnswersKaby' : 'lcAnswersTeam', { NAME }),
              right: h(Btn, { kb: 'kybernos-kyber-lc-agent-change', disabled: s.busy, onClick: () => lcSet({ who: true, pick: '', err: '', said: '' }) }, L('lcChange')) })),
          fresh ? null : h('details', { className: 'kbky-lcadv' }, h('summary', null, L('lcWhere')),
            h('fieldset', { disabled: true, className: 'kbky-lcwhere' }, h('legend', { className: 'kbky-hide' }, L('lcWhere')),
              h('label', { className: 'on' }, h('input', { type: 'radio', name: 'kbky-where-' + c.id, checked: true, readOnly: true }), h('span', null, h('b', null, L('lcHere')), ' · ', L('lcHereSub'))),
              h('label', null, h('input', { type: 'radio', name: 'kbky-where-' + c.id, checked: false, readOnly: true }), h('span', null, L('lcShared') + ' · ' + L('soon'))),
              h('label', null, h('input', { type: 'radio', name: 'kbky-where-' + c.id, checked: false, readOnly: true }), h('span', null, L('lcCloud') + ' · ' + L('soon'))))),
          s.confirm
            ? h('div', { className: 'kbky-panel', 'data-kb': 'kybernos-kyber-lc-confirm' }, h('p', { className: 'kbky-line' }, L('lcRemoveQ')),
              h('div', { className: 'kbky-actions' },
                h(Btn, { kb: 'kybernos-kyber-lc-remove-yes', danger: true, disabled: s.busy, onClick: () => { void lcRemove([c.id]) } }, L('lcRemove')),
                h(Btn, { kb: 'kybernos-kyber-lc-remove-no', onClick: () => lcSet({ confirm: false }) }, L('cancel'))))
            : h('div', { className: 'kbky-actions' },
              linked ? h(Btn, { kb: 'kybernos-kyber-lc-off', disabled: s.busy, onClick: () => { void act({ off: true }).then((j) => { if (j.ok === true) lcSet({ said: L('lcSaidOff') }) }) } }, L('lcUnlink')) : null,
              h(Btn, { kb: 'kybernos-kyber-lc-remove', danger: true, disabled: s.busy, onClick: () => lcSet({ confirm: true }) }, L('lcRemove'))))
      }

      /** One of the account's two doors, always {NAME}'s: its row and its code, its pause, and what it can and cannot do. */
      const CloudPanel = ({ v, kind }) => {
        const c = cloudConns(v).find((x) => x.kind === kind)
        if (c === undefined) return h('p', { className: 'kbky-note' }, L(v === null ? 'loading' : v.kind))
        return h('section', { className: 'kbky-lcdetail', 'data-kb': 'kybernos-kyber-lc-detail', 'data-state': c.state, 'aria-label': lcName(c) },
          h(PanelTop, { c, title: lcName(c), sub: (kind === 'telegram' ? 'Telegram' : 'WhatsApp · ' + L('beta')) + ' · ' + L('lcAccount') }),
          h('div', { className: 'kbky-chlist kbky-collist' }, kind === 'telegram' ? telegramChanRow(v) : whatsappChanRow(v),
            h(ChannelPanel, { view: v, channel: kind }), cloudMute(v, kind),
            h(ChanRow, { kb: 'kybernos-kyber-lc-agent', stateKey: 'on', mark: null, name: L('lcAnswers', { who: NAME }), sub: L(kind === 'telegram' ? 'lcOwnTg' : 'lcOwnWa', { NAME }) })),
          h('div', { className: 'kbky-does', 'data-kb': 'kybernos-kyber-column-rights' }, h('b', null, L('doesK')), h('span', null, L('msgDoes')), h('b', null, L('neverK')), h('span', null, L('msgNever'))),
          h('span', { className: 'kbky-asks', 'data-kb': 'kybernos-kyber-column-tag' }, L('kabyTag')))
      }

      const Item = ({ kb, brand, name, sub, extra, onClick }) => h('button', { type: 'button', className: 'kbky-item', 'data-kb': kb, onClick }, BRAND[brand](34),
        h('span', { className: 'kbky-lctext' }, h('b', null, name), h('span', { className: 'kbky-lcsub' }, sub)), extra === undefined ? null : extra, Ic('chev', 16))
      /** « New connection »: what can be connected, by what it is for. A line whose bundle is not loaded is not drawn. */
      const AddPanel = () => {
        const u = remoteUi()
        const go = (panel) => () => lcOpen(panel, { via: 'new' })
        const group = (title, items, kb) => { const l = items.filter((x) => x !== null); return l.length === 0 ? null : h('div', { className: 'kbky-items' }, h('h3', { className: 'kbky-glabel', 'data-kb': kb }, title), l) }
        const item = (k, brand, name, sub, panel, extra) => h(Item, { key: k, kb: 'kybernos-kyber-lc-add-' + k, brand, name, sub, extra, onClick: go(panel) })
        const team = state.lc.from !== '' && state.lc.from !== 'kaby'
        return h('div', { className: 'kbky-lcadd', 'data-kb': 'kybernos-kyber-lc-add' },
          group(team ? L('lcTalkTo', { who: lcAgentName(state.lc.from) }) : L('lcTalk'), [
            item('telegram', 'telegram', 'Telegram', L('lcTgSub'), 'tg'), item('whatsapp', 'whatsapp', 'WhatsApp', L('beta'), 'wa'),
            team ? null : item('mail', 'mail', L('lcMail'), L('lcMailSub'), 'mail'), team ? null : item('phone', 'phone', L('lcPhone'), L('lcPhoneSub'), 'phone')]),
          team ? null : group(L('lcOpenHere'), [
            u !== null && typeof u.Phone === 'function' ? item('kabyapp', 'kabyapp', L('lcPhoneDev'), L('lcPhoneDevSub', { NAME }), 'app', typeof u.PhoneState === 'function' ? h('span', { className: 'kbky-lcstate' }, h(u.PhoneState)) : undefined) : null,
            u !== null && typeof u.Browsers === 'function' ? item('browser', 'browser', L('lcBrowsers'), L('lcBrowsersSub'), 'browser') : null], 'kybernos-kyber-lc-remote-tag'),
          team || doorPage() === null ? null : group(L('lcOtherAi', { NAME }), [item('mcp', 'mcp', L('lcMcp', { NAME }), 'Claude Code, Codex, Cursor…', 'mcp')]),
          h('p', { className: 'kbky-lcsoon' }, L('soon'), h('span', { 'data-kb': 'kybernos-kyber-lc-add-wechat' }, BRAND.wechat(16), 'WeChat'), h('span', { 'data-kb': 'kybernos-kyber-lc-add-imessage' }, BRAND.imessage(16), 'iMessage (' + L('imMac') + ')')))
      }
      /** Telegram or WhatsApp: {NAME}'s own (with the account) or one of the person's (on this computer, for any agent). */
      const ChoicePanel = ({ v, kind }) => {
        const wa = kind === 'whatsapp'
        const c = cloudConns(v).find((x) => x.kind === kind)
        const out = v !== null && v.kind === 'signedOut'
        const team = state.lc.from !== '' && state.lc.from !== 'kaby'
        const linked = c !== undefined && c.state === 'ready'
        const cloudId = wa ? 'k-whatsapp' : 'k-telegram'
        const mine = async () => { lcOpen(cloudId, { via: wa ? 'wa' : 'tg' }); const d = c === undefined ? '' : (wa ? v.whatsapp : v.telegram).state; if (d === 'unlinked' && !slotOf(kind).starting && !pairLive(kind)) void pairStart(kind) }
        const card = (kb, title, tag, points, disabled, onClick) => h('button', { type: 'button', className: 'kbky-choice', 'data-kb': kb, disabled, onClick }, h('span', { className: 'kbky-choiceh' }, h('b', null, title), tag === '' ? null : h('span', null, tag)), h('ul', null, points.map((p, i) => h('li', { key: i }, p))))
        return h('div', { className: 'kbky-choices' },
          card('kybernos-kyber-lc-kaby', L(wa ? 'lcKabyNum' : 'lcKabyBot', { NAME }), team ? L('lcAlwaysKaby', { NAME }) : linked ? L('lcAlready') : L('lcSimplest'),
            [L('lcEven2'), L(wa ? 'lcWa24' : 'lcOneCode', { NAME }), L(out ? 'lcSignFirst' : 'lcWithAccount')], team || c === undefined, () => { void mine() }),
          out && !team ? h('div', { className: 'kbky-actions' }, h(Btn, { kb: 'kybernos-kyber-lc-signin2', onClick: signIn }, L('lcSignIn'))) : null,
          card('kybernos-kyber-lc-own', L(wa ? 'lcOwnNum' : 'lcOwnBot'), '', [L('lcAnyAgent', { NAME }), L('lcNoAccount'), L(wa ? 'lcSecond' : 'lcMinute')], state.lc.busy, () => { void lcAdd(kind) }),
          lcError())
      }
      const OrderPanel = ({ kind }) => h('div', { className: 'kbky-lcorder', 'data-kb': 'kybernos-kyber-lc-order' }, BRAND[kind](44),
        h('p', null, L(kind === 'mail' ? 'lcOrderMail' : 'lcOrderTel')),
        h(Btn, { kb: 'kybernos-kyber-lc-order-go', go: true, onClick: () => { void openAccount(kind === 'mail' ? 'email' : 'phone') } }, L('lcOrderGo')))
      const signIn = () => { try { window.dispatchEvent(new CustomEvent('kybernos-cloud:open')) } catch (e) { /* the account card is not mounted */ } }

      /** The side panel: on the right of the page, the whole width on a phone. Escape or a click beside it closes it, and the focus goes back where it was. */
      const Drawer = (props) => {
        const box = React.useRef(null)
        const back = props.onBack
        React.useEffect(() => {
          const before = document.activeElement
          const onKey = (e) => {
            const el = box.current
            if (el === null) return
            // The « Allow this … ? » card and the account's sheet are drawn above the panel: what is typed there is theirs.
            if (document.activeElement !== null && document.activeElement !== document.body && !el.contains(document.activeElement)) return
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); lcOpen(''); return }
            if (e.key !== 'Tab') return
            const all = Array.from(el.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),summary,[tabindex="0"]')).filter((x) => x.getClientRects().length > 0)
            if (all.length === 0) return
            const i = all.indexOf(document.activeElement)
            if (e.shiftKey ? i <= 0 : i === all.length - 1) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus() }
          }
          window.addEventListener('keydown', onKey, true)
          return () => { window.removeEventListener('keydown', onKey, true); try { if (before !== null && before.isConnected) before.focus() } catch (e) { /* it left the page */ } }
        }, [])
        // Another panel took the place of the one that held the focus.
        React.useEffect(() => {
          const el = box.current
          if (el === null) return
          el.scrollTop = 0
          if (!el.contains(document.activeElement)) { const x = el.querySelector('[data-kb="kybernos-kyber-lc-panel-close"]'); if (x !== null) x.focus({ preventScroll: true }) }
        }, [props.panel])
        return h('div', { className: 'kbky-back', onMouseDown: (e) => { if (e.target === e.currentTarget) lcOpen('') } },
          h('div', { ref: box, className: 'kbky-side', role: 'dialog', 'aria-modal': 'true', 'aria-label': props.label, 'data-kb': 'kybernos-kyber-lc-panel', 'data-panel': props.panel },
            h('div', { className: 'kbky-sideh' },
              back === null ? null : h('button', { type: 'button', className: 'kbky-x', 'data-kb': 'kybernos-kyber-lc-back', 'aria-label': L('lcBack'), onClick: back }, Ic('back', 18)),
              h('h2', null, props.title),
              h('button', { type: 'button', className: 'kbky-x', 'data-kb': 'kybernos-kyber-lc-panel-close', 'aria-label': L('lcPanelClose'), onClick: () => lcOpen('') }, Ic('x', 18))),
            props.children))
      }
      /** What the side panel holds: its title and its body; null when there is nothing (closed, or a connection that is gone). */
      const lcPanelOf = (v) => {
        const p = state.lc.panel
        const u = remoteUi()
        if (p === '') return null
        if (p === 'new') return [state.lc.from !== '' && state.lc.from !== 'kaby' ? L('lcNewFor', { who: lcAgentName(state.lc.from) }) : L('lcWhich'), h(AddPanel)]
        if (p === 'tg' || p === 'wa') return [L(p === 'wa' ? 'lcWhichWa' : 'lcWhichTg'), h(ChoicePanel, { v, kind: p === 'wa' ? 'whatsapp' : 'telegram' })]
        if (p === 'mail' || p === 'phone') return [L(p === 'mail' ? 'lcMail' : 'lcPhone'), h(OrderPanel, { kind: p })]
        if (p === 'k-telegram' || p === 'k-whatsapp') return [L('lcOne'), h(CloudPanel, { v, kind: p.slice(2) })]
        if (p === 'app') return [L('lcAppRow', { NAME }), u !== null && typeof u.Phone === 'function' ? h(u.Phone) : h('p', { className: 'kbky-note' }, L('lcPanelGone'))]
        if (p === 'browser') return [L('lcBrowsers'), u !== null && typeof u.Browsers === 'function' ? h(u.Browsers) : h('p', { className: 'kbky-note' }, L('lcPanelGone'))]
        if (p === 'mcp') { const door = doorPage(); return [door !== null ? '' : L('lcMcp', { NAME }), door !== null ? h(door) : h('p', { className: 'kbky-note' }, L('lcPanelGone'))] }
        const c = (state.lc.list || []).find((x) => x.id === p)
        return c === undefined ? null : [L(state.lc.fresh === p ? (c.kind === 'telegram' ? 'lcOwnBot' : 'lcOwnNum') : 'lcOne'), h(LocalPanel, { c })]
      }

      const LC_PER = 6
      /** The list, the search and the filters once it is long, or what to do first when it is empty. */
      const ConnList = ({ rows }) => {
        const s = state.lc
        if (rows.length === 0) {
          return h('div', { className: 'kbky-lcempty', 'data-kb': 'kybernos-kyber-lc-empty' }, h('span', { className: 'kbky-logos', 'aria-hidden': 'true' }, BRAND.telegram(38), BRAND.whatsapp(38), BRAND.kabyapp(38), BRAND.mcp(38)),
            h('b', null, L('lcEmptyH')), h('p', { className: 'kbky-line' }, L('lcEmpty', { NAME })), h(NewButton))
        }
        const big = rows.length > LC_PER
        const hit = big ? lcFilter(rows, s.filter, s.query) : rows
        const shown = big && !s.all ? hit.slice(0, LC_PER) : hit
        const chips = [['all', L('lcAll')], ['telegram', 'Telegram'], ['whatsapp', 'WhatsApp'], ['todo', L('lcToSet')]]
        return h(React.Fragment, null,
          big ? h('div', { className: 'kbky-lcfind' },
            h('input', { className: 'kbky-input kbky-lcsearch', type: 'search', value: s.query, placeholder: L('lcSearch'), 'aria-label': L('lcSearch'), 'data-kb': 'kybernos-kyber-lc-search', onChange: (e) => lcSet({ query: e.target.value }) }),
            h('div', { className: 'kbky-lcchips', role: 'group', 'aria-label': L('lcFilter') },
              chips.map(([id, label]) => h('button', { key: id, type: 'button', className: 'kbky-lcchipbtn' + (s.filter === id ? ' on' : ''), 'aria-pressed': s.filter === id ? 'true' : 'false', 'data-kb': 'kybernos-kyber-lc-filter-' + id, onClick: () => lcSet({ filter: id }) }, label + ' ' + rows.filter((c) => lcMatch(c, id)).length)))) : null,
          hit.length === 0 ? h('p', { className: 'kbky-note', 'data-kb': 'kybernos-kyber-lc-none' }, L('lcNone'))
            : h('div', { className: 'kbky-lctable' },
              h('div', { className: 'kbky-lcrow kbky-lcth', 'aria-hidden': 'true' }, h('span', null, L('lcColConn')), h('span', null, L('lcColWho')), h('span', null, L('lcColState')), h('span', null)),
              shown.map((c) => h('button', { key: c.id, type: 'button', className: 'kbky-lcrow kbky-lcitem', 'data-kb': 'kybernos-kyber-lc-item', 'data-id': c.id, 'aria-haspopup': 'dialog', onClick: () => lcOpen(c.id) },
                h('span', { className: 'kbky-lcmain' }, BRAND[c.kind === 'app' ? 'kabyapp' : c.kind](34), h('span', { className: 'kbky-lctext' }, h('span', { className: 'kbky-lcname' }, lcName(c)), h('span', { className: 'kbky-lcsub' }, lcRowSub(c)))),
                h('span', { className: 'kbky-lcwho' }, h(Av, { id: c.agentGone === true ? 'kaby' : c.agent, name: lcAgent(c) }), h('span', null, lcAgent(c))),
                h(Status, { of: c }), Ic('chev', 16)))),
          hit.length > shown.length ? h('div', { className: 'kbky-actions' }, h(Btn, { kb: 'kybernos-kyber-lc-more', onClick: () => lcSet({ all: true }) }, L('lcMore', { n: hit.length - shown.length }))) : null)
      }
      const NewButton = () => h(Btn, { kb: 'kybernos-kyber-lc-new', go: true, big: true, onClick: () => lcOpen('new') }, Ic('plus', 18), L('lcWhich'))

      /** The list of connections, what waits above it, the two folds under it, and the side panel. Reads and writes this bundle's own route; a token goes in once and never comes back. */
      const LocalConnect = (props) => {
        const view = props !== undefined && props !== null && props.view !== undefined ? props.view : null
        const s = state.lc
        const moving = Array.isArray(s.list) && s.list.some((c) => LC_MOVING.indexOf(c.state) >= 0)
        React.useEffect(() => {
          void lcRead()
          // Every 2 s while one moves (a WhatsApp scan code changes every 20 s or so), every 8 s otherwise.
          const id = setInterval(() => { if (document.visibilityState !== 'hidden') void lcRead() }, moving ? 2000 : 8000)
          return () => clearInterval(id)
        }, [moving])
        React.useEffect(() => {
          const door = async () => { if (doorPage() === null) return; const j = await readJson('/kybernos-door/setup?lang=en'); if (j !== null && j.ok === true && j.lastCallAt !== state.lc.doorAt) lcSet({ doorAt: j.lastCallAt }) }
          void door()
          const id = setInterval(() => { if (document.visibilityState !== 'hidden') void door() }, 30000)
          return () => clearInterval(id)
        }, [])
        const rows = lcRows(view)
        const drafts = (s.list || []).filter((c) => lcDraft(c) && c.id !== s.panel)
        const onlyTg = drafts.every((c) => c.kind === 'telegram')
        const open = lcPanelOf(view)
        const { ok, todo } = { ok: rows.filter((c) => lcStatus(c)[0] === 'ok').length, todo: rows.filter((c) => c.state !== 'ready').length }
        return h('div', { className: 'kbky-group kbky-local', 'data-kb': 'kybernos-kyber-local' },
          drafts.length === 0 ? null : h('div', { className: 'kbky-banner', 'data-kb': 'kybernos-kyber-lc-drafts' },
            h('span', { className: 'kbky-ta' }, h('b', null, L((onlyTg ? 'lcDraftsTg' : 'lcDrafts') + (drafts.length > 1 ? 'N' : '1'), { n: drafts.length })), h('span', null, L(drafts.length > 1 ? 'lcDraftsSubN' : 'lcDraftsSub1'))),
            h('span', { className: 'kbky-actions' }, h(Btn, { kb: 'kybernos-kyber-lc-drafts-go', disabled: s.busy, onClick: () => lcOpen(drafts[0].id, { fresh: drafts[0].id }) }, L('lcFinish')),
              h(Btn, { kb: 'kybernos-kyber-lc-drafts-remove', disabled: s.busy, onClick: () => { void lcRemove(drafts.map((c) => c.id)) } }, L('lcDrop')))),
          s.list === null && view === null ? h('p', { className: 'kbky-note' }, L('loading')) : h(ConnList, { rows }),
          h('div', { className: 'kbky-folds' },
            h(LcDash, { list: s.list || [], ok, todo, agents: [...new Set(rows.map(lcAgent))] }),
            view === null ? null : h('details', { className: 'kbky-fold', 'data-kb': 'kybernos-kyber-computer-fold' }, h('summary', null, h('b', null, L('lcWorksOn')), h('span', null, computerFace().sub), Ic('chev', 16)), h('div', { className: 'kbky-foldb' }, h(ComputerBlock, { view })))),
          open === null ? null : h(Drawer, { panel: s.panel, title: open[0], label: open[0] === '' ? L('lcMcp', { NAME }) : open[0], onBack: s.via === '' ? null : () => lcOpen(s.via, { via: s.via === 'new' ? '' : 'new' }) }, open[1]))
      }

      /** The computer's state as a chip: awake, asleep, being set up, on request. */
      const computerChip = (hm, kb) => {
        if (hm === null) return h('span', { className: 'kbky-chip', 'data-kb': kb }, L('onRequest'))
        const st = hm.state
        const cls = st === 'running' ? ' ok' : TRANSIENT.indexOf(st) >= 0 ? ' warn' : st === 'failed' ? ' err' : ''
        return h('span', { className: 'kbky-chip' + cls, 'data-kb': kb }, S['st_' + st] !== undefined ? L('st_' + st) : L('st_other', { state: st }))
      }

      /** The sub-block « {NAME}'s computer » of the Kybernos Connect page: the computer {NAME} works on, as a select. « This computer » is always there (it needs no account and no
       *  server); next to it the cloud computers of the account, with the state of the chosen one and the one thing the plan lets the person do. The choice is remembered. */
      /** The cloud computers the select offers: those of the account (the one linked to {NAME} is `home`); with none yet, one entry stands for the Home made at the first request. None without an account. */
      const cloudChoices = (v) => {
        const signed = v.kind === 'ok'
        const hm = signed ? v.home : null
        const name = hm !== null && hm.name !== '' ? hm.name : HOME_NAME
        const cloud = signed ? v.computers.slice() : []
        if (hm !== null && hm.id !== '' && !cloud.some((c) => c.id === hm.id)) cloud.push({ id: hm.id, name })
        return !signed ? [] : (cloud.length > 0 ? cloud : [{ id: 'cloud', name }])
      }
      /** A pick of the select: « local » is remembered by the browser; a cloud computer is remembered too and linked to {NAME} by the host. Settings › Kaby calls it through the seam. */
      const pickWhere = (val) => {
        if (val === 'local') { setWhere('local'); return }
        setWhere('cloud')
        if (val !== 'cloud') void setComputer(val)
      }
      /** The pick as data (the seam's `where()`): `local` or not, the cloud computers offered, the one picked, and the state of the linked one. Null until the account has answered. */
      const whereView = () => {
        const v = state.view
        if (v === null) return null
        const hm = v.kind === 'ok' ? v.home : null
        const local = whereOf(state.where, v) === 'local'
        const clouds = cloudChoices(v)
        return { signedIn: v.kind === 'ok', local, computers: clouds.map((c) => ({ id: c.id, name: c.name })), picked: local ? 'local' : (hm !== null && clouds.some((c) => c.id === hm.id) ? hm.id : clouds[0].id), state: hm === null ? '' : hm.state, paused: hm === null ? '' : hm.paused }
      }
      const ComputerBlock = (props) => {
        const v = props.view
        const signed = v.kind === 'ok'
        const hm = signed ? v.home : null
        const local = whereOf(state.where, v) === 'local'
        const free = !local && hm !== null && hm.manualControl === false
        const st = hm === null ? '' : hm.state
        const busy = state.busy !== ''
        const clouds = cloudChoices(v)
        const picked = local ? 'local' : (hm !== null && clouds.some((c) => c.id === hm.id) ? hm.id : clouds[0].id)
        // One row per computer: its name, where it stands when that is known, and the mark of the one in use.
        const rows = [{ key: 'local', name: localWord(), sub: h('span', { 'data-kb': local ? 'kybernos-kyber-computer-state' : undefined }, L('ready')) }]
          .concat(clouds.map((c) => ({ key: c.id, name: L('cloudName', { name: c.name }), sub: !local && c.id === picked ? computerChip(hm, 'kybernos-kyber-computer-state') : null })))
        const field = h('div', { className: 'kbky-radios', role: 'radiogroup', 'aria-label': L('pickLead'), 'data-kb': 'kybernos-kyber-pick', 'data-value': picked },
          rows.map((r) => h('button', { key: r.key, type: 'button', role: 'radio', 'aria-checked': String(r.key === picked), className: 'kbky-radio', 'data-value': r.key, onClick: () => { if (r.key !== picked) pickWhere(r.key) } },
            h('span', { className: 'kbky-ta' }, h('b', null, r.name), r.sub), h('span', { className: 'kbky-dot', 'aria-hidden': 'true' }))))
        const line = local ? h('p', { className: 'kbky-line', 'data-kb': 'kybernos-kyber-local-line' }, L('txt_local'))
          : hm === null ? h('p', { className: 'kbky-line' }, L('noHome'))
            : st === 'creating' ? h('div', { className: 'kbky-row' }, h('span', { className: 'kbky-spin', 'aria-hidden': 'true' }), h('span', { className: 'kbky-line' }, L('txt_creating')))
              : h('p', { className: 'kbky-line' }, S['txt_' + st] !== undefined ? L('txt_' + st) : L('st_other', { state: st }))
        const acts = local || hm === null || free ? null : h('div', { className: 'kbky-actions' },
          st === 'suspended' ? h(Btn, { kb: 'kybernos-kyber-wake', disabled: busy, onClick: () => { void computerAction('resume') } }, L('wake')) : null,
          st === 'running' ? h(Btn, { kb: 'kybernos-kyber-sleep', disabled: busy, onClick: () => { void computerAction('suspend') } }, L('sleep')) : null,
          st === 'running' ? h(Btn, { kb: 'kybernos-kyber-pcopen', disabled: busy, onClick: () => { void computerAction('open') } }, Ic('ext', 14), L('openPc')) : null)
        return h('div', { className: 'kbky-group', 'data-kb': 'kybernos-kyber-computer' },
          h('h3', { className: 'kbky-glabel' }, L('compH')),
          field,
          h('div', { className: 'kbky-tb' },
            line,
            !local && hm !== null && hm.paused !== '' ? h('p', { className: 'kbky-warn' }, L(hm.paused === 'hours' ? 'pr_hours' : 'pr_other')) : null,
            state.computerError !== '' ? h('p', { className: 'kbky-err', role: 'alert', 'data-kb': 'kybernos-kyber-computer-error' }, L(state.computerError)) : null,
            free ? h('p', { className: 'kbky-cap', 'data-kb': 'kybernos-kyber-upsell' }, L('upsell')) : null),
          acts !== null || free
            ? h('div', { className: 'kbky-tf' }, acts, free ? h(Btn, { kb: 'kybernos-kyber-upgrade', onClick: upgrade }, Ic('star', 14), L('upgrade')) : null)
            : null)
      }

      /** Under a door's row on the Kybernos Connect page, only while there is something to do about it: the code to scan, what happened to it, or the question before disconnecting.
       *  One panel for the two doors (`props.channel`, Telegram by default); WhatsApp's controls carry the same names with `wa-` after `kybernos-kyber-`, so the two can be told apart. */
      const ChannelPanel = (props) => {
        useTick(1000)
        const v = props.view
        const ch = props.channel === 'whatsapp' ? 'whatsapp' : 'telegram'
        const wa = ch === 'whatsapp'
        const tg = wa ? v.whatsapp : v.telegram
        const s = slotOf(ch)
        const kb = (name) => (wa ? name.replace('kybernos-kyber-', 'kybernos-kyber-wa-') : name)
        const W = (tgKey, waKey) => L(wa ? waKey : tgKey)
        const panel = (kind, ...kids) => h('section', { className: 'kbky-panel', 'data-kb': wa ? 'kybernos-kyber-whatsapp' : 'kybernos-kyber-telegram', 'data-state': kind }, ...kids)
        const again = () => { void pairStart(ch) }
        const note = (kind, hKey, pText, retry) => panel(kind,
          h('div', { className: 'kbky-pcol' }, h('h3', null, L(hKey)), h('p', { className: 'kbky-sub left' }, pText),
            retry ? h('div', { className: 'kbky-actions' }, h(Btn, { primary: true, kb: kb('kybernos-kyber-retry'), onClick: again }, L('newCode'))) : null))
        if (tg.state === 'off' || tg.state === 'old' || tg.state === 'closed') return null
        if (tg.state === 'linked') {
          if (!s.confirmDisc) return null
          return panel('disconnect', h('div', { className: 'kbky-pcol' }, h('h3', null, W('discQ', 'waDiscQ')),
            h('div', { className: 'kbky-actions' },
              h(Btn, { danger: true, kb: kb('kybernos-kyber-unlink-yes'), onClick: () => { void unlink(ch) } }, L('confirm')),
              h(Btn, { kb: kb('kybernos-kyber-unlink-no'), onClick: () => { s.confirmDisc = false; emit() } }, L('cancel')))))
        }
        if (s.starting) return panel('starting', h('div', { className: 'kbky-row' }, h('span', { className: 'kbky-spin', 'aria-hidden': 'true' }), h('span', { className: 'kbky-sub left' }, L('preparing'))))
        const face = pairingFace(s.pairing, Date.now(), mayRenew(ch))
        if (face.kind === 'none' || face.kind === 'done') return null
        if (face.kind === 'expired') return note('expired', 'exH', L('exP'), true)
        if (face.kind === 'declined') {
          if (face.reason === 'taken') return note('taken', W('taH', 'waTaH'), W('taP', 'waTaP'), true)
          if (face.reason === 'botmade' && !wa) return note('botmade', 'bmH', L('bmP'), false)
          return note('declined', 'deH', W('deP', 'waDeP'), true)
        }
        if (face.kind === 'error') {
          if (face.code === 'not_found') return wa ? note('closed', 'waOfH', L('waDown'), true) : note('off', 'ofH', L('ofP'), false)
          if (face.code === 'unsupported') return note('old', 'oldH', L('oldWhy'), false)
          return panel('error', h('div', { className: 'kbky-pcol' }, h('h3', null, W('cH', 'waCH')), h('p', { className: 'kbky-sub left' }, L(face.code === 'rate_limited' ? 'peRate' : 'pe')),
            h('div', { className: 'kbky-actions' }, h(Btn, { primary: true, kb: kb('kybernos-kyber-retry'), onClick: again }, L('retry')))))
        }
        const p = s.pairing
        const scanned = face.kind === 'scanned'
        const cancel = () => { void pairCancel(ch) }
        const tokenOf = /pair_([A-Za-z0-9_-]+)$/u.exec(typeof p.link === 'string' ? p.link : '')
        // The same single-use token, written by hand: the person opens the bot in Telegram (any device, any app) and writes « /start pair_… », or writes « pair_… » to the number in
        // WhatsApp. Nothing leaves DSH.
        const typed = tokenOf === null ? '' : wa ? (typeof p.number === 'string' && p.number !== '' ? 'pair_' + tokenOf[1] : '') : (typeof p.bot !== 'string' || p.bot === '' ? '' : '/start pair_' + tokenOf[1])
        // Telegram's own app on this computer, without the t.me page in between (the token and the bot name were checked by the host).
        const appLink = wa || tokenOf === null || typeof p.bot !== 'string' || !/^[A-Za-z0-9_]{3,64}$/u.test(p.bot) ? '' : 'tg://resolve?domain=' + p.bot + '&start=pair_' + tokenOf[1]
        // Nothing arrived after a while (Telegram: the person may have only opened the chat of a bot already used, and must press Start / Restart): say so, and show the message to send.
        const stuck = !wa && face.stuck === true
        const copyCode = () => {
          try { void navigator.clipboard.writeText(typed).then(() => { s.copied = true; emit(); setTimeout(() => { s.copied = false; emit() }, 1800) }).catch(() => { /* refused: it is on the screen */ }) } catch (e) { /* no clipboard */ }
        }
        // Two sets of words, one per width (the style sheet shows one): a narrow screen gets a short sheet whose first action is « Open Telegram », the code behind « Other ways to link ».
        const both = (wide, narrow) => h(React.Fragment, null, h('span', { className: 'kbky-w' }, wide), h('span', { className: 'kbky-n' }, narrow))
        return panel(scanned ? 'scanned' : 'waiting',
          h('div', { className: 'kbky-pbody' + (s.showCode || stuck ? ' open' : '') },
            scanned ? null : h('div', { className: 'kbky-pqr' }, h(Qr, { qr: p.qr })),
            h('div', { className: 'kbky-pcol' },
              h('h3', null, scanned ? L(W('scH', 'waScH')) : both(L(W('cH', 'waCH')), L(W('linkTg', 'linkWa')))),
              scanned
                ? h(React.Fragment, null, h('p', { className: 'kbky-sub left' }, L(wa ? 'waScP' : 'scP', { who: face.sender === '' ? '…' : face.sender })),
                  h('div', { className: 'kbky-row' }, h('span', { className: 'kbky-spin', 'aria-hidden': 'true' }), h('span', { className: 'kbky-sub left' }, W('scWait', 'waScWait'))))
                : h(React.Fragment, null,
                  h('ol', { className: 'kbky-steps kbky-w' }, h('li', null, W('s1', 'waS1')), h('li', null, W('s2', 'waS2')), h('li', null, W('s3', 'waS3'))),
                  h('ol', { className: 'kbky-steps kbky-n', 'data-kb': kb('kybernos-kyber-short-steps') }, h('li', null, W('n1', 'waN1')), h('li', null, W('n2', 'waN2')), h('li', null, W('n3', 'waN3')))),
              h('div', { className: 'kbky-actions' },
                h(Btn, { primary: !scanned, href: p.link, kb: kb('kybernos-kyber-open') }, wa ? BRAND.whatsapp(18) : BRAND.telegram(18), W('openTg', 'openWa')),
                h('span', { className: 'kbky-sub left kbky-leftline', 'data-kb': kb('kybernos-kyber-left') }, both(L('expiresIn', { t: clock(face.left) }), L('oneTime', { t: clock(face.left) }))),
                h('button', { type: 'button', className: 'kbky-link', 'data-kb': kb('kybernos-kyber-cancel'), onClick: cancel }, L(scanned ? 'notMe' : 'cancel'))),
              !scanned && appLink !== '' ? h('a', { className: 'kbky-link kbky-openapp', href: appLink, 'data-kb': kb('kybernos-kyber-open-app') }, L('openApp')) : null,
              stuck && typed !== '' ? h('p', { className: 'kbky-stuck', 'data-kb': kb('kybernos-kyber-stuck') }, h('strong', null, L('stuckH')), ' ', L('stuckP', { bot: '@' + p.bot })) : null,
              // While the help is shown the message is open under it: the fold button would only come between the two.
              !scanned && typed !== '' && !stuck ? h('button', { type: 'button', className: 'kbky-link', 'data-kb': kb('kybernos-kyber-code'), 'aria-expanded': String(s.showCode), onClick: () => { s.showCode = !s.showCode; emit() } }, both(L('noCam'), L('otherWays'))) : null,
              !scanned && typed !== '' && (s.showCode || stuck)
                ? h('div', { className: 'kbky-codebox', 'data-kb': kb('kybernos-kyber-code-box') },
                  h('span', { className: 'kbky-sub left' }, wa ? L('waCodeIntro', { number: p.number }) : L('codeIntro', { bot: '@' + p.bot })),
                  h('div', { className: 'kbky-row' },
                    h('code', { className: 'kbky-cmd', 'data-kb': kb('kybernos-kyber-code-text') }, typed),
                    h(Btn, { kb: kb('kybernos-kyber-code-copy'), onClick: copyCode }, L(s.copied ? 'codeCopied' : 'codeCopy'))))
                : null)))
      }

      // ═══ Where things stand, in one place: the remote control, Telegram and the computer (the strip's chips, its popover and the tab say the same words) ═══
      /** The phone link as the strip and the tab say it, from kybernos-mobile's own status; null while this DSH has no phone link (no such bundle, or it is not running). */
      const remoteFace = () => {
        const r = state.remote
        if (r === null || typeof r !== 'object' || r.ok !== true || r.available === false) return null
        const n = Array.isArray(r.devices) ? r.devices.length : 0
        if (r.enabled === false) return { key: 'off', cls: '', chip: L('rmChipOff'), sub: L('rmSubOff') }
        if (r.configured === false) return { key: 'none', cls: '', chip: L('rmChipNone'), sub: L('rmSubNone') }
        // The plan does not include the phone link (the host's `entitled` is false; null is « not known yet » and says nothing): neither « ready » nor a phone count is true, and the window
        // that « Set up… » opens already says so (recette L1-104). Signed out, the window says « Sign in needed » first: so does nothing here claim a plan.
        if (r.entitled === false && r.connected !== false) return { key: 'locked', cls: '', chip: L('rmChipLocked'), sub: L('rmSubLocked') }
        if (n > 0) return { key: 'linked', cls: 'ok', chip: L(n === 1 ? 'rmChip1' : 'rmChipN', { n }), sub: L(n === 1 ? 'rmSub1' : 'rmSubN', { n }) }
        return { key: 'ready', cls: 'ok', chip: L('rmChipReady'), sub: L('rmSubReady') }
      }
      /** Inside the Kybernos phone app (its WebView says `KybernosHost/<v> (ios|android)`) the engine runs ON the phone: « This computer » is « This phone » there. */
      const APP_UA = /KybernosHost\/[0-9][0-9A-Za-z.+-]* \((?:ios|android)\)/
      const onPhoneApp = () => { try { return APP_UA.test(String(window.navigator.userAgent)) } catch (e) { return false } }
      const localWord = () => L(onPhoneApp() ? 'thisPhone' : 'thisComputer')
      /** The computer {NAME} works on, as a chip and as a sentence. */
      const computerFace = () => {
        const v = state.view
        const ok = v !== null && v.kind === 'ok'
        if (!ok || whereOf(state.where, v) === 'local') return { key: 'local', cls: 'ok', icon: onPhoneApp() ? 'phone' : 'monitor', chip: localWord() + ' · ' + L('ready'), sub: localWord() + ' · ' + L('ready') }
        const hm = v.home
        const name = hm !== null && hm.name !== '' ? hm.name : HOME_NAME
        const st = hm === null ? L('onRequest') : (S['st_' + hm.state] !== undefined ? L('st_' + hm.state) : hm.state)
        return { key: 'cloud', cls: hm !== null && hm.state === 'running' ? 'ok' : '', icon: 'cloud', chip: name + ' · ' + st, sub: L('cloudName', { name }) + ' · ' + st }
      }
      /** The three lines of the strip's popover and of the tab: what each of the three is, where it stands, and the one button that opens the screen that sets it up (offered only while
       *  the bundle that draws that screen is there). */
      const StatusList = () => {
        const v = state.view
        const ok = v !== null && v.kind === 'ok'
        const rm = remoteFace()
        const go = (kb, label, page) => { const open = pageOpener(page === undefined ? 'kaby' : page); return open === null ? undefined : h(Btn, { kb, onClick: open }, label) }
        return h('div', { className: 'kbky-chlist kbky-statuslist', 'data-kb': 'kybernos-kyber-status-list' },
          rm === null ? null : h(ChanRow, { key: 'remote', kb: 'kybernos-kyber-row-remote', stateKey: rm.key, mark: Ic('phone', 18), name: L('remote'), sub: rm.sub, right: go('kybernos-kyber-set-remote', L('setUp'), 'remote') }),
          ok ? h(ChanRow, { key: 'telegram', kb: 'kybernos-kyber-tg-row', stateKey: telegramRow(v).key, mark: BRAND.telegram(20), name: L('telegram'), sub: telegramRow(v).sub, warn: telegramRow(v).warn === true,
            right: go('kybernos-kyber-set-telegram', v.telegram.state === 'unlinked' ? L('connect') : L('manageRow')) }) : null,
          h(ChanRow, { key: 'computer', kb: 'kybernos-kyber-row-computer', stateKey: computerFace().key, mark: Ic(computerFace().icon, 18), name: L('compH'), sub: computerFace().sub, right: go('kybernos-kyber-set-computer', L('setUp')) }))
      }

      // ═══ Kaby's own chat is a native DSH conversation: its session, and how to reach it ═══════════════════════════
      // `sessions` makes a chat (it answers the new session's id); `uiWorkspace` is DSH's own shell: it opens a chat and pins it.
      // Asked for at the moment of use: a re-applied plugin keeps working with whatever the shell offers then.
      const svc = (name) => { try { return CTX !== null ? CTX.get(name) : null } catch (e) { return null } }
      // Another bundle draws things in the same chat (the new-chat cards): it cannot subscribe to this store, and it renders before the pointer
      // is read on a page load, so it is told, by a window event, the moment the chat that is Kaby's becomes known.
      const announceSession = () => { try { window.dispatchEvent(new CustomEvent('kb-kyby-session', { detail: { sessionId: state.kybySid } })) } catch (e) { /* no window */ } }
      /** Reads which chat is Kaby's: its id, or null when there is none yet. `undefined` when the host could not say (a cut link, no route,
       *  its folder failing): what was known stays, and nothing may be made or forgotten on that answer. */
      const readSessionPointer = async () => {
        const r = await readJson('/kybernos-cloud/kyby/native')
        if (r === null || r.ok !== true) return undefined
        const was = state.kybySid
        state.kybySid = typeof r.sessionId === 'string' ? r.sessionId : null
        state.kybyCwd = typeof r.cwd === 'string' && r.cwd !== '' ? r.cwd : null
        emit()
        if (state.kybySid !== was) announceSession()
        return state.kybySid
      }
      /** Both of DSH's lists have arrived. They start empty, `phase: 'pending'`: until then an absent chat says nothing about which chats exist
       *  (taken as an answer, it made a new Kaby chat at each start of the phone app). An engine whose lists say no phase is taken as loaded. */
      const shellReady = () => {
        try {
          const snap = svc('sessions').list.getSnapshot()
          const ws = svc('uiWorkspace').workspaces.list.getSnapshot()
          return snap !== null && snap !== undefined && typeof snap.byId === 'object' && snap.phase !== 'pending' &&
            ws !== null && ws !== undefined && Array.isArray(ws.items) && ws.phase !== 'pending'
        } catch (e) { return false }
      }
      /** Waits for them, 20 s at most: a slow phone link takes a few seconds. False when they never came. */
      const waitForShell = async (tries = 80, waitMs = 250) => {
        for (let i = 0; i < tries; i += 1) {
          if (shellReady()) return true
          await new Promise((resolve) => setTimeout(resolve, waitMs))
        }
        return shellReady()
      }
      /** The chat exists AND belongs to a workspace: one made without a folder (the first build did that) asks the person to choose one. */
      const sessionExists = (sid) => {
        try {
          const snap = svc('sessions').list.getSnapshot()
          if (snap === null || snap === undefined || snap.byId === null || typeof snap.byId !== 'object' || snap.byId[sid] === undefined) return false
          const ws = svc('uiWorkspace').workspaces.list.getSnapshot()
          return ws !== null && ws !== undefined && Array.isArray(ws.items) && ws.items.some((i) => i !== null && Array.isArray(i.sessionIds) && i.sessionIds.includes(sid))
        } catch (e) { return false }
      }
      /**
       * A chat made for Kaby starts in DSH's own « workspace-write, ask » mode instead of the profile's full access: DSH asks before a command that leaves its folder or a tool that changes
       * something, in its own approval card, and no plugin seam is needed. Applied ONCE, when the chat is made: whatever the person picks later in the composer stays theirs, and a Kaby chat
       * that already exists is not touched. DSH switches a chat's mode with its own slash command, on a chat that is materialized, which takes a moment after it is opened. Never throws.
       */
      const ASK_PRESET = 'workspace-write'
      const askFirst = async (sessionsSvc, sid, tries = 20, waitMs = 250) => {
        for (let i = 0; i < tries; i += 1) {
          try {
            const bound = sessionsSvc.binding(sid)
            const live = bound !== null && bound !== undefined ? bound.session : null
            if (live !== null && live !== undefined && typeof live.command === 'function') {
              const r = await live.command('/permission ' + ASK_PRESET)
              return r !== null && typeof r === 'object' && r.ok === true && r.value !== null && typeof r.value === 'object' && r.value.matched === true
            }
          } catch (e) { /* not materialized yet: try again */ }
          await new Promise((resolve) => setTimeout(resolve, waitMs))
        }
        return false
      }
      /** Opens Kaby's conversation, making it the first time (a blank DSH chat, remembered by the host, which gives it Kaby's identity). */
      const openChat = async () => {
        if (state.opening) return false
        state.opening = true
        state.openFailed = false
        emit()
        try {
          const sessionsSvc = svc('sessions')
          const uiSvc = svc('uiWorkspace')
          if (sessionsSvc === null || sessionsSvc === undefined || typeof sessionsSvc.create !== 'function' || uiSvc === null || uiSvc === undefined || typeof uiSvc.openSession !== 'function') throw new Error('no sessions service')
          if (!(await waitForShell())) throw new Error('the chat list has not arrived')
          let sid = await readSessionPointer()
          if (sid === undefined) throw new Error('which chat is Kaby\'s could not be read')
          let made = false
          if (sid === null || !sessionExists(sid)) {
            // `sessions.create` answers the new session's id itself (and throws when it cannot); older shapes answer an object.
            // In Kaby's own folder, as a workspace of its own and already chosen: DSH's « New chat » reuses a blank chat of the workspace it is
            // in, never this one, and the person is not asked for a folder.
            let workspaceId = null
            const wsSvc = svc('workspaces')
            if (state.kybyCwd !== null && wsSvc !== null && wsSvc !== undefined && typeof wsSvc.create === 'function') {
              const ws = await wsSvc.create({ path: state.kybyCwd })
              workspaceId = ws !== null && typeof ws === 'object' && typeof ws.workspaceId === 'string' ? ws.workspaceId : null
              try { if (workspaceId !== null && typeof wsSvc.rename === 'function') await wsSvc.rename(workspaceId, NAME) } catch (e) { /* the folder's own name stays */ }
            }
            const born = await sessionsSvc.create(workspaceId !== null ? { workspaceId } : (state.kybyCwd === null ? {} : { cwd: state.kybyCwd }))
            const v = born !== null && typeof born === 'object' && born.value !== null && born.value !== undefined ? born.value : born
            sid = typeof v === 'string' ? v : (v !== null && typeof v === 'object' && typeof v.sessionId === 'string' ? v.sessionId : null)
            if (typeof sid !== 'string' || sid === '') throw new Error('no session made')
            const w = await postJson('/kybernos-cloud/kyby/native/set', { sessionId: sid })
            if (w === null || w.ok !== true) throw new Error('the session could not be remembered')
            state.kybySid = sid
            made = true
            announceSession()
          }
          uiSvc.openSession(sid)
          if (made) void askFirst(sessionsSvc, sid)
          return true
        } catch (e) {
          state.openFailed = true
          state.openError = String(e && e.message ? e.message : e).slice(0, 200)
          return false
        } finally {
          state.opening = false
          emit()
        }
      }

      // ═══ The phone's « Kaby » app: DSH has no address for a conversation, so this page opens Kaby's by the shell's own call ═══
      // kybernos-mobile's phone page serves the same DSH twice: at /__kb/ (the whole computer) and at /__kb/kaby/ (the Kaby app). DSH runs in a frame of that page, on
      // the same origin, so it can read which one it is in. Once DSH lists its sessions and workspaces its own startup restoration has run, so the call below is the
      // later navigation and wins: Kaby's conversation opens, by the same openChat() as the sidebar row (which makes the chat the first time). Never throws.
      const KABY_APP_PATH = '/__kb/kaby/'
      // The Kybernos phone app can also ask for « Kaby mode » (its WebView's user agent ends with `KybernosHost/<v> (ios|android) KabyMode/<n>`, see kybernos-mobile): then the page opens on Kaby's conversation,
      // whatever DSH it shows (a cloud computer, the person's own computer, an engine on the phone). The test is the user agent itself, so it does not depend on which bundle loaded first.
      const KABY_MODE_UA = /KybernosHost\/[0-9][0-9A-Za-z.+-]* \((?:ios|android)\) KabyMode\/[1-9][0-9]{0,2}/
      const inKabyMode = () => { try { return KABY_MODE_UA.test(String(window.navigator.userAgent)) } catch (e) { return false } }
      const inKabyApp = () => { try { return inKabyMode() || (window.parent !== window && window.parent.location.pathname === KABY_APP_PATH) } catch (e) { return false } }
      let kabyAppOpened = false
      const openKabyApp = () => {
        if (kabyAppOpened || !inKabyApp()) return undefined
        let timer = null
        let tries = 0
        let stopped = false
        const pause = (ms) => new Promise((resolve) => { timer = setTimeout(resolve, ms) })
        const tick = async () => {
          if (stopped || kabyAppOpened) return
          tries += 1
          if (shellReady()) {
            kabyAppOpened = true
            await pause(600)
            if (stopped) { kabyAppOpened = false; return }
            // one more try when the first fails: a chat made while DSH is still loading its workspaces
            if (!(await openChat())) { await pause(3000); if (!stopped) await openChat() }
            return
          }
          if (tries < 120) timer = setTimeout(tick, 500)
        }
        void tick()
        return () => { stopped = true; clearTimeout(timer) }
      }

      // The person's own name, portrait and voice for Kaby (the bundle kybernos-kaby-customisation, when it is there): read from its seam, re-read when it says it changed.
      const kabySeam = () => { try { const k = window.__KB_KABY__; return k !== undefined && k !== null && typeof k.profile === 'function' ? k : null } catch (e) { return null } }
      const useKaby = () => {
        const [, setTick] = React.useState(0)
        React.useEffect(() => {
          const again = () => setTick((n) => n + 1)
          try { window.addEventListener('kb-kaby-profile', again) } catch (e) { return undefined }
          return () => { try { window.removeEventListener('kb-kaby-profile', again) } catch (e) { /* gone */ } }
        }, [])
        const k = kabySeam()
        try { return k === null ? null : k.profile() } catch (e) { return null }
      }
      /** Kaby's drawn character, from the one component of the Suite's first run (`__KB_KABY_FACE__`), or null where it is not there. */
      const kabyDrawing = (face) => {
        try {
          const f = window.__KB_KABY_FACE__
          if (f === undefined || f === null || typeof f.svg !== 'function') return null
          return h('span', { className: 'kbky-face', 'aria-hidden': 'true', 'data-kb': 'kybernos-kyber-face', 'data-face': face, dangerouslySetInnerHTML: { __html: String(f.svg(document, { face: face, portrait: null }).outerHTML) } })
        } catch (e) { return null }
      }
      /** The picture of Kaby: the person's own, else the character they chose, else (nothing draws it) the first letter of its name. */
      const KabyAv = (props) => {
        if (props.me.portrait !== null) return h('img', { className: 'kbky-av', src: props.me.portrait.url, alt: '', 'data-kb': 'kybernos-kyber-portrait' })
        const drawn = kabyDrawing(typeof props.me.character === 'string' ? props.me.character : 'kaby')
        if (drawn !== null) return drawn
        return h('svg', { className: 'kbky-av', viewBox: '0 0 100 100', 'aria-hidden': 'true' }, h('circle', { cx: 50, cy: 50, r: 50 }), h('text', { x: 50, y: 67, textAnchor: 'middle', fontSize: 52, fontWeight: 700 }, (props.me.name.trim().charAt(0) || 'K').toUpperCase()))
      }

      const useStore = () => {
        const [, setTick] = React.useState(0)
        React.useEffect(() => {
          const fn = () => setTick((n) => n + 1)
          listeners.add(fn)
          // The phone link (kybernos-mobile) says when the person switched it, linked a phone or removed one: the strip must not wait for the next poll to say so.
          const again = () => { void load() }
          try { window.addEventListener('kybernos-mobile:changed', again) } catch (e) { /* no window events */ }
          if (state.view === null) void load()
          if (state.kybySid === null) void readSessionPointer()
          const poll = setInterval(() => { if (document.visibilityState !== 'hidden') void load() }, 30000)
          return () => { listeners.delete(fn); clearInterval(poll); try { window.removeEventListener('kybernos-mobile:changed', again) } catch (e) { /* no window events */ } }
        }, [])
      }

      /** What the status chip says, from the view and the pairing. */
      const statusOf = (v) => {
        const tg = v !== null && v.kind === 'ok' ? v.telegram.state : null
        if (tg === 'linked') return ['ok', 'stOn']
        if (tg === null || tg === 'off' || tg === 'old') return ['', 'stNone']
        return pairingFace(state.pairing, Date.now()).kind === 'scanned' ? ['warn', 'stWait'] : ['', 'stOff']
      }

      /** A linked messaging app that no longer works: the bot blocked in Telegram, or WhatsApp's number not reachable. The server says nothing else that would count. */
      const brokenChannel = (v) => v !== null && v.kind === 'ok' && ((v.telegram.state === 'linked' && v.telegram.blocked === true) || (v.whatsapp.state === 'linked' && v.whatsapp.broken === true))
      /** The root attribute the style sheet reads to put the orange dot on Settings › Kybernos Connect. */
      const BROKEN_ATTR = 'data-kb-kaby-broken'
      const markBroken = () => { try { const el = document.documentElement; if (brokenChannel(state.view)) el.setAttribute(BROKEN_ATTR, '1'); else el.removeAttribute(BROKEN_ATTR) } catch (e) { /* no page */ } }

      /** Nothing is drawn above the composer (owner, 2026-11-27: no strip). This keeps the state read while a chat is on screen, so the dot of the Settings row is true. */
      const KybyWatch = () => {
        useStore()
        React.useEffect(markBroken)
        return null
      }

      /** The page the menu row used to open, and the new-chat card still opens: what Kaby is, the way into its conversation, the strip. */
      /** The Suite's « ? How it works » for this bundle, or nothing where the Suite does not offer it. */
      const helpPill = () => {
        try { return typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-kyber' }) : null } catch (e) { return null }
      }

      const Page = () => {
        useStore()
        const me = useKaby()
        const face = me === null ? kabyDrawing('kaby') : h(KabyAv, { me: me })
        const v = state.view
        const three = h('div', { className: 'kbky-three' },
          [['phone', 'b1h', 'b1p'], ['cloud', 'b2h', 'b2p'], ['shield', 'b3h', 'b3p']].map((b) => h('div', { key: b[0] }, Ic(b[0], 20), h('b', null, L(b[1])), h('span', null, L(b[2])))))
        const chip = statusOf(v)
        return h('div', { className: 'kbky-page', 'data-kb': 'kybernos-kyber-page' },
          h('div', { className: 'kbky-hero' },
            h('div', { className: 'kbky-herot' }, face === null ? h('span', { className: 'kbky-glyph' }, Ic('kyby', 22)) : h('span', { className: 'kbky-heroface' }, face), h('div', { className: 'kbky-row wrap' },
              h('div', { className: 'kbky-row kbky-identity' }, h('b', { className: 'kbky-name' }, me === null ? L('title') : me.name), helpPill()),
              h('span', { className: 'kbky-chip ' + chip[0] }, L(chip[1])))),
            h('h1', null, L('heroH')), h('p', { className: 'kbky-lead' }, L('intro')),
            h('div', { className: 'kbky-actions' }, h(Btn, { primary: true, kb: 'kybernos-kyber-openchat', disabled: state.opening, onClick: () => { void openChat() } }, L('openChat'))),
            h('p', { className: 'kbky-sub left' }, L('openChatHint')),
            state.openFailed ? h('p', { className: 'kbky-err', role: 'alert' }, L('openChatFail')) : null,
            three),
          h(StatusList))
      }

      /** The tab of the right-hand panel: the same three lines as the strip's list, with room only for them. */
      const Pane = () => {
        useStore()
        const v = state.view
        const head = h('div', { className: 'kbky-head' },
          h('h2', { className: 'kbky-h' }, L('title')),
          h('button', { type: 'button', className: 'kbky-btn', onClick: () => { void load() }, disabled: state.loading, 'data-kb': 'kybernos-kyber-refresh' }, state.loading ? L('loading') : L('refresh')))
        if (v === null) return h('div', { className: 'kbky', 'data-kb': 'kybernos-kyber-pane' }, head, h('p', { className: 'kbky-note' }, L('loading')))
        if (v.kind !== 'ok') return h('div', { className: 'kbky', 'data-kb': 'kybernos-kyber-pane' }, head, h('p', { className: 'kbky-note' }, L(v.kind)), h(StatusList))
        return h('div', { className: 'kbky', 'data-kb': 'kybernos-kyber-pane' }, head,
          h(StatusList),
          v.accountUrl !== '' ? h('div', { className: 'kbky-actions' }, h('button', { type: 'button', className: 'kbky-link', 'data-kb': 'kybernos-kyber-account', onClick: () => { void openAccount('account') } }, L('manage'))) : null)
      }

      /** The body of the Kybernos Connect page: what the account's state asks for, then the connections (they need no account). Which computer {NAME} works on is folded under them. */
      const ChannelsColumn = () => {
        useStore()
        React.useEffect(markBroken)
        // Leaving the page closes its panel; what was opened from another page (`connectSeam.add`) is set before this one mounts.
        React.useEffect(() => () => { Object.assign(state.lc, lc0()) }, [])
        const v = state.view
        return h('div', { className: 'kbky-col', 'data-kb': 'kybernos-kyber-column' },
          v === null || v.kind === 'ok' ? null
            : v.kind === 'signedOut' ? h('div', { className: 'kbky-banner', 'data-kb': 'kybernos-kyber-column-note' }, h('span', { className: 'kbky-ta' }, h('b', null, L('lcSignH')), h('span', null, L('lcSignP', { NAME }))), h(Btn, { kb: 'kybernos-kyber-lc-signin', onClick: signIn }, L('lcSignIn')))
              : h('p', { className: 'kbky-note', 'data-kb': 'kybernos-kyber-column-note' }, L(v.kind)),
          h(LocalConnect, { view: v }))
      }

      /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title); the bare title where the Suite is not there. */
      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
      /** Settings › Kybernos Connect: the messaging apps {NAME} answers from, and the computer it works on. The page's one sentence about itself lives in its « ? ». */
      /** « + New connection » at the top right, once there is a list (an empty page has it in its middle). Redrawn with the store, which the body below reads. */
      const HeadButton = () => {
        const [, tick] = React.useState(0)
        React.useEffect(() => { const fn = () => tick((n) => n + 1); listeners.add(fn); return () => { listeners.delete(fn) } }, [])
        return lcRows(state.view).length === 0 ? null : h(NewButton)
      }
      const ConnectPage = () => h('div', { className: 'kbky-connect', 'data-kb': 'kybernos-kyber-connect' },
        h('div', { className: 'kbky-chead' },
          h('div', null, pageHead({ id: 'kybernos-kyber', lead: L('lcLead', { NAME }), title: L('connectPage'), as: 'h1', className: 'kbky-page-title' }), h('p', { className: 'kbky-line' }, L('lcLead', { NAME }))),
          h(HeadButton)),
        h(ChannelsColumn))

      // ═══ style: DSH tokens with a fallback, never a hard-coded theme colour ══════════════════════════════════════
      const CSS = [
        '.kbky{box-sizing:border-box;height:100%;overflow:auto;padding:10px 12px 20px;color:var(--dsw-alias-label-primary,#222);font-size:var(--dsh-content-font-size-secondary,13.5px)}',
        '.kbky-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:2px 2px 10px}',
        '.kbky-h{margin:0;font-size:16px;font-weight:600}',
        '.kbky-page{box-sizing:border-box;display:flex;flex-direction:column;gap:14px;min-height:100%;max-width:880px;margin:0 auto;padding:18px 20px 20px;color:var(--dsw-alias-label-primary,#222);font-size:var(--dsh-content-font-size-secondary,13.5px)}',
        '.kbky-hero{display:flex;flex-direction:column;gap:10px}',
        '.kbky-herot{display:flex;align-items:center;gap:12px}',
        '.kbky-glyph{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none;background:var(--dsw-alias-button-primary-fill,#0f1115);color:var(--dsw-alias-label-primary-foreground,#fff)}',
        '.kbky-heroface{display:block;flex:none;width:44px;height:44px}.kbky-heroface>.kbky-face,.kbky-heroface>.kbky-av{width:44px;height:44px}',
        '.kbky-identity,.kbky-herot>.kbky-row{min-width:0}.kbky-name{font-size:16px;overflow-wrap:anywhere}',
        '.kbky-row{display:flex;align-items:center;gap:8px}.kbky-row.wrap{flex-wrap:wrap}',
        '.kbky-page h1{margin:0;font-size:calc(var(--kb-fs,15px)*22/15);line-height:1.25;font-weight:500;letter-spacing:-.012em;text-wrap:balance}',
        '@media (max-width:600px){.kbky-page h1{font-size:17px;line-height:1.2;letter-spacing:-.02em}.kbky-herot{gap:8px}}',
        '.kbky-lead{margin:0;font-size:15px;line-height:1.55;color:var(--dsw-alias-label-secondary,#666);max-width:62ch}',
        '.kbky-three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-top:10px}',
        '.kbky-three>div{padding:12px 14px;border-radius:12px;background:var(--dsw-alias-bg-layer-1,rgba(127,127,127,.08));display:flex;flex-direction:column;gap:6px}',
        '.kbky-three span{color:var(--dsw-alias-label-secondary,#666);font-size:13px}',
        '.kbky-chip{display:inline-flex;align-items:center;gap:6px;padding:2px 10px;border-radius:99px;font-size:12px;white-space:nowrap;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-chip.ok{border-color:transparent;background:var(--dsw-alias-state-success-bg,rgba(34,197,94,.16));color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#15803d) 55%,var(--dsw-alias-label-primary,#222))}',
        '.kbky-chip.warn{border-color:transparent;background:var(--dsw-alias-state-warn-bg,rgba(245,158,11,.18));color:color-mix(in srgb,var(--dsw-alias-state-warn-label,#a8530a) 55%,var(--dsw-alias-label-primary,#222))}',
        '.kbky-face{display:block;flex:none;width:28px;height:28px}.kbky-face>svg{display:block;width:100%;height:100%}',
        '.kbky-av{width:28px;height:28px;border-radius:50%;object-fit:cover;flex:none;display:block}',
        '.kbky-av circle{fill:var(--dsw-alias-button-primary-fill,#0f1115)}',
        '.kbky-av text{fill:var(--dsw-alias-label-primary-foreground,#fff)}',
        '.kbky-statuslist .kbky-crow{padding-block:6px}',
        '.kbky-steps{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:9px;counter-reset:s}',
        '.kbky-steps li{display:flex;gap:10px;counter-increment:s}',
        '.kbky-steps li::before{content:counter(s);flex:none;width:22px;height:22px;border-radius:99px;display:grid;place-items:center;font-size:12px;font-weight:650;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3))}',
        '.kbky-qr{width:196px;height:196px;border-radius:12px;overflow:hidden;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3))}',
        '.kbky-qr svg{display:block;width:100%;height:100%}.kbky-qr.dim svg{opacity:.18}',
        '.kbky-spin{width:22px;height:22px;border-radius:99px;border:3px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-top-color:var(--dsw-alias-label-primary,#222);animation:kbky-sp 1s linear infinite}',
        '@keyframes kbky-sp{to{transform:rotate(360deg)}}',
        '@media (prefers-reduced-motion: reduce){.kbky-spin{animation:none}}',
        '.kbky-line{margin:0;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-sub{margin:0;color:var(--dsw-alias-label-secondary,#666);font-size:12.5px;text-align:center}.kbky-sub.left{text-align:left}',
        '.kbky-note{margin:8px 0;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-warn{margin:0;color:var(--dsw-alias-state-warn-label,#a8530a)}',
        '.kbky-err{margin:0;color:var(--dsw-alias-state-error-primary,#b91c1c)}',
        '.kbky-actions{display:flex;flex-wrap:wrap;gap:8px;align-items:center}',
        '.kbky-ownform{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 6px}',
        '.kbky-owaqr{display:flex;flex-wrap:wrap;gap:16px;align-items:center}',
        '.kbky-owaqr .kbky-qr{width:196px;flex:none}',
        '.kbky-lcmsghead{display:flex;align-items:center;justify-content:space-between;gap:6px}',
        '@media (max-width:600px){.kbky-lcperiods{flex-wrap:nowrap}}',
        '.kbky-lcbar0{height:2px;background:var(--dsw-alias-border-l3,rgba(127,127,127,.4))}',
        '.kbky-lcagents{min-width:0;display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:12px;border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3))}',
        '.kbky-lclegend{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-secondary,#666)}.kbky-lclegend b{font-size:13px;color:var(--dsw-alias-label-primary,inherit)}',
        '.kbky-lclegend span,.kbky-lctiprow>span{display:flex;align-items:center;gap:5px}.kbky-lclegend i,.kbky-lctip i{display:inline-block;width:8px;height:8px;border-radius:2px}',
        '.kbky-lcperiods,.kbky-lcchips{display:flex;gap:4px;flex-wrap:wrap}',
        '.kbky-lcchipbtn{min-height:28px;padding:0 10px;border-radius:999px;border:.5px solid var(--dsw-alias-border-l3,rgba(127,127,127,.4));background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer}',
        '.kbky-lcchipbtn.on{background:var(--dsw-alias-interactive-bg-active,rgba(127,127,127,.18));border-color:var(--dsw-alias-border-l4,rgba(127,127,127,.7));font-weight:600}',
        '.kbky-lcbar{position:relative;flex:1;min-width:0;height:100%;display:flex;flex-direction:column-reverse;gap:1px;outline:none;transition:opacity .15s}.kbky-lcbar.dim{opacity:.45}',
        '.kbky-lcbar>span{border-radius:2px;transform-origin:bottom;animation:kbkyGrow .5s cubic-bezier(.2,.8,.2,1) both}',
        '.kbky-lcbar:focus-visible{box-shadow:0 0 0 2px var(--dsw-alias-border-focus,#3b82f6);border-radius:3px}',
        '@keyframes kbkyGrow{from{transform:scaleY(0)}to{transform:scaleY(1)}}',
        '.kbky-lctip{position:absolute;bottom:calc(100% + 6px);left:50%;transform:translateX(-50%);z-index:5;min-width:150px;padding:8px 10px;border-radius:10px;background:var(--dsw-alias-bg-l1,#1d1d1c);color:var(--dsw-alias-label-primary,#eee);border:.5px solid var(--dsw-alias-border-l3,rgba(127,127,127,.4));box-shadow:0 6px 20px var(--dsw-alias-shadow-l2,rgba(0,0,0,.25));font-size:12px;display:flex;flex-direction:column;gap:3px;pointer-events:none}',
        '.kbky-lctiprow{display:flex;justify-content:space-between;gap:10px;white-space:nowrap}',
        '.kbky-lcagentrow{display:flex;align-items:center;gap:8px}.kbky-lcagentname{width:min(180px,38%);flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbky-lcagentbar{flex:1;height:6px;border-radius:3px;background:var(--dsw-alias-bg-l3,rgba(127,127,127,.2));overflow:hidden;display:flex}.kbky-lcagentbar i{background:var(--dsw-alias-brand-primary,#f07a2a);border-radius:3px;transform-origin:left;animation:kbkyGrow .5s ease-out both}',
        '.kbky-lcagentn{width:52px;flex:none;text-align:right;color:var(--dsw-alias-label-secondary,#666)}.kbky-lcagentrow.on .kbky-lcagentn{color:var(--dsw-alias-label-primary,inherit);font-weight:600}',
        '.kbky-input.kbky-lcsearch{flex:none;width:100%;box-sizing:border-box}',
        '@media (prefers-reduced-motion:reduce){.kbky-lcbar>span,.kbky-lcagentbar i{animation:none}}',
        '.kbky-lctext{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}',
        '.kbky-lcbody{display:flex;flex-direction:column;gap:12px}',
        '.kbky-lcwhere{margin:10px 0 0;padding:0;border:0;display:flex;flex-direction:column;gap:6px;opacity:.75}.kbky-lcwhere legend{padding:0 0 6px;font-size:13px;font-weight:600}',
        '.kbky-lcwhere label{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;border:.5px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));font-size:13px}.kbky-lcwhere label.on{border-color:var(--dsw-alias-border-l4,rgba(127,127,127,.5))}',
        '.kbky-ownqrbox{width:132px;flex:none;display:flex;flex-direction:column;gap:6px}',
        '.kbky-ownqr .kbky-ownqrbox .kbky-qr{width:132px;height:132px}',
        '.kbky-ownqrbox .kbky-note{margin:0;text-align:center}',
        '.kbky-ownsteps{flex:1 1 220px;min-width:0;display:flex;flex-direction:column;gap:10px}',
        '.kbky-owacode{margin:10px 0;font-size:28px;font-weight:650;letter-spacing:.18em;font-variant-numeric:tabular-nums}',
        '.kbky-input{flex:1 1 220px;min-width:0;min-height:34px;padding:6px 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-bg-base,transparent);color:inherit;font:inherit}',
        '.kbky-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#d8323c);outline-offset:1px}',
        '.kbky-btn{display:inline-flex;align-items:center;gap:8px;min-height:34px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:9px;padding:6px 12px;cursor:pointer;font:inherit;color:inherit;text-decoration:none;background:var(--dsw-alias-bg-base,rgba(127,127,127,.1))}',
        '.kbky-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.22))}',
        '.kbky-btn.pri{background:var(--dsw-alias-button-primary-fill,#0f1115);border-color:var(--dsw-alias-button-primary-fill,#0f1115);color:var(--dsw-alias-label-primary-foreground,#fff);font-weight:600}',
        '.kbky-btn.danger{color:var(--dsw-alias-state-error-primary,#b91c1c);border-color:var(--dsw-alias-state-error-primary,#b91c1c)}',
        '.kbky-btn[disabled]{opacity:.6;cursor:default}',
        '.kbky-btn:focus-visible,.kbky-link:focus-visible,.kbky-sw:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c6ef5);outline-offset:2px}',
        '.kbky-link{border:0;background:none;padding:0;font:inherit;font-size:13px;color:var(--dsw-alias-label-secondary,#666);text-decoration:underline;cursor:pointer;text-align:left}',
        '.kbky-chip.err{border-color:transparent;background:var(--dsw-alias-state-error-bg,rgba(236,19,19,.12));color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#b91c1c) 55%,var(--dsw-alias-label-primary,#222))}',
        '.kbky-th{display:flex;align-items:center;gap:10px;min-height:32px}.kbky-th b{font-size:14px;font-weight:600}',
        '.kbky-mark{width:32px;height:32px;border-radius:9px;display:grid;place-items:center;flex:none;background:var(--dsw-alias-bg-base,rgba(127,127,127,.08));border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2))}',
        '.kbky-chlist{display:flex;flex-direction:column}',
        '.kbky-crow{display:grid;grid-template-columns:32px minmax(0,1fr) auto;gap:12px;align-items:center;min-height:50px}',
        '.kbky-crow+.kbky-crow{border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2))}',
        '.kbky-ta{display:flex;flex-direction:column;min-width:0}.kbky-ta b{font-size:14px;font-weight:600}',
        '.kbky-ta .kbky-btn{align-self:flex-start;margin-top:8px}',
        '.kbky-ta span{font-size:12.5px;color:var(--dsw-alias-label-secondary,#666)}.kbky-ta>span.warn{color:var(--dsw-alias-state-warn-label,#a8530a)}',
        '.kbky-ra{display:flex;gap:8px;align-items:center}',
        '.kbky-iconlink{display:inline-flex;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-sw{position:relative;width:40px;height:24px;flex:none;padding:0;border:0;border-radius:99px;cursor:pointer;background:var(--dsw-alias-border-l2,rgba(127,127,127,.45))}',
        '.kbky-sw.on{background:var(--dsw-alias-state-success-primary,#22a559)}',
        '@media (max-width:700px),(pointer:coarse){.kbky-sw::before{content:"";position:absolute;inset:-10px -2px}}',
        '.kbky-swk{position:absolute;top:3px;inset-inline-start:3px;width:18px;height:18px;border-radius:99px;background:var(--dsw-alias-label-secondary,#61666b);transition:inset-inline-start .15s}',
        '.kbky-sw.on .kbky-swk{inset-inline-start:19px;background:var(--dsw-alias-label-primary-foreground,#fff)}',
        '.kbky-sw[disabled]{opacity:.45;cursor:default}',
        '@media (prefers-reduced-motion: reduce){.kbky-swk{transition:none}}',
        '.kbky-tb{display:flex;flex-direction:column;gap:8px;flex:1;min-height:0}',
        '.kbky-tf{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:auto}',
        '.kbky-cap{margin:0;font-size:12.5px;color:var(--dsw-alias-label-secondary,#666)}',
        // the code panel (on the Kybernos Connect page, under Telegram's row): the code to scan, what happened to it, or the question before disconnecting
        '.kbky-panel{padding:14px;border-radius:16px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3))}',
        '.kbky-pbody{display:flex;gap:16px;align-items:flex-start}',
        '.kbky-pqr .kbky-qr{width:132px;height:132px}',
        '.kbky-pcol{display:flex;flex-direction:column;gap:10px;min-width:0;flex:1}.kbky-pcol h3{margin:0;font-size:14px;font-weight:650}',
        '.kbky-codebox{display:flex;flex-direction:column;gap:6px}',
        '.kbky-stuck{margin:0;font-size:13px;line-height:1.45;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-stuck strong{color:var(--dsw-alias-label-primary,inherit);font-weight:650}',
        '.kbky-cmd{flex:1;min-width:0;padding:6px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2));background:var(--dsw-alias-bg-base,rgba(127,127,127,.08));font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;overflow-wrap:anywhere;user-select:all}',
        '.kbky-col{display:flex;flex-direction:column;gap:14px;min-width:0;color:var(--dsw-alias-label-primary,#222);font-size:var(--dsh-content-font-size-secondary,13.5px)}',
        // « It does / Never »: two short lines under the messaging apps, the same look as the remote control's three lines on the other side of the screen
        '.kbky-does{display:grid;grid-template-columns:auto minmax(0,1fr);gap:4px 12px;padding:10px 12px;border-radius:10px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#222) 5%,transparent);font-size:12.5px;line-height:1.45;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-does>b{color:var(--dsw-alias-label-primary,#222);font-weight:600;white-space:nowrap}',
        '.kbky-collist .kbky-crow{padding-block:8px}',
        '.kbky-collist .kbky-crow:not(:first-child){border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2))}',
        '.kbky-collist .kbky-panel{margin:4px 0 10px;background:color-mix(in srgb,var(--dsw-alias-label-primary,#222) 5%,transparent);border-color:transparent}',
        '.kbky-badge{height:20px;padding:0 8px;margin-inline-start:8px;font-weight:400;vertical-align:1px}',
        // narrow: one column, and no QR (nobody scans their own screen: the button is the way)
        '@media (max-width:760px){.kbky-three{grid-template-columns:minmax(0,1fr)}.kbky-pqr{display:none}.kbky-page{padding:14px 12px}}',
        '.kbky .kbky-pbody{flex-direction:column}',
        '.kbky-connect{display:flex;flex-direction:column;gap:20px;max-width:860px}',
        '[data-slot="settings.section"]:has(.kbky-connect){width:100%;max-width:none}',
        // ── Kybernos Connect (mock-up v3): the head, the banners, the table, the folds, the side panel ──
        '.kbky-chead{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}.kbky-chead>div{min-width:0;flex:1 1 300px}.kbky-chead .kbky-line{margin-top:4px}',
        '.kbky-btn.go{background:var(--kb-selector-confirm,#cb461b);border-color:transparent;color:var(--kb-on-accent,#fff);font-weight:600}.kbky-btn.go:hover:not(:disabled){filter:brightness(1.08)}',
        '.kbky-btn.big{min-height:48px;padding:10px 20px;border-radius:12px;font-size:15px;justify-content:center}',
        '.kbky-btn,.kbky-item,.kbky-choice,.kbky-x{transition:transform .14s cubic-bezier(.23,1,.32,1)}.kbky-btn:active:not(:disabled),.kbky-x:active{transform:scale(.97)}.kbky-item:active,.kbky-choice:active:not(:disabled){transform:scale(.99)}',
        '.kbky-group.kbky-local{gap:20px}.kbky-local>.kbky-note{margin:0}',
        '.kbky-banner{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:12px 16px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-bg-layer-2,transparent)}.kbky-banner>.kbky-ta{flex:1 1 260px;gap:2px}',
        '.kbky-lctable,.kbky-folds{display:flex;flex-direction:column;border-radius:14px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-bg-layer-2,transparent);overflow:hidden}',
        '.kbky-lcrow{display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr) 150px 16px;gap:16px;align-items:center;box-sizing:border-box;width:100%;padding:10px 16px}',
        '.kbky-lcth{padding-block:9px;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary,#666);background:color-mix(in srgb,var(--dsw-alias-label-primary,#222) 5%,transparent)}',
        '.kbky-lcitem{min-height:68px;border:0;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2));background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}',
        '@media (hover:hover){.kbky-lcitem:hover,.kbky-fold>summary:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}.kbky-item:hover,.kbky-choice:hover:not(:disabled){border-color:var(--dsw-alias-border-l4,rgba(127,127,127,.6));background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}.kbky-x:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}}',
        '.kbky-lcitem:focus-visible,.kbky-fold>summary:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4a7bd0);outline-offset:-2px}.kbky-item:focus-visible,.kbky-choice:focus-visible,.kbky-x:focus-visible,.kbky-lcchipbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4a7bd0);outline-offset:2px}',
        '.kbky-lcitem>svg,.kbky-item>svg:last-child,.kbky-fold>summary>svg{color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-lcmain,.kbky-lcwho{display:flex;align-items:center;gap:13px;min-width:0}.kbky-lcwho{gap:8px;font-size:13.5px}.kbky-lcwho>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbky-lcname,.kbky-lctitle{font-weight:600;overflow-wrap:anywhere}.kbky-lcname{font-size:14.5px}.kbky-lctitle{font-size:18px;line-height:1.25}.kbky-lcsub{font-size:12.5px;line-height:1.4;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-who-av{display:grid;place-items:center;flex:none;border-radius:50%;font-size:12px;font-weight:700;color:var(--kb-on-accent,#fff);background:var(--kb-selector-confirm,#cb461b)}',
        '.kbky-st{display:inline-flex;align-items:center;gap:7px;font-size:13.5px;color:var(--dsw-alias-label-secondary,#666)}.kbky-st i{width:8px;height:8px;border-radius:50%;flex:none;background:currentColor}',
        '.kbky-st.ok{color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#16a34a) 60%,var(--dsw-alias-label-primary,#222))}.kbky-st.wait{color:color-mix(in srgb,var(--dsw-alias-state-warn-label,#a8530a) 75%,var(--dsw-alias-label-primary,#222))}.kbky-st.err{color:color-mix(in srgb,var(--dsw-alias-state-error-primary,#dc2626) 75%,var(--dsw-alias-label-primary,#222))}',
        '.kbky-lcfind{display:flex;flex-direction:column;gap:10px}.kbky-lcfind .kbky-lcsearch{min-height:42px;padding-inline:14px;border-radius:11px}',
        '.kbky-lcempty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:44px 20px;text-align:center;border-radius:14px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-bg-layer-2,transparent)}.kbky-lcempty>b{margin-top:6px;font-size:16px;font-weight:600}.kbky-lcempty>.kbky-btn{margin-top:10px}.kbky-logos{display:flex}.kbky-logos>svg+svg{margin-inline-start:-8px}',
        '.kbky-fold+.kbky-fold{border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2))}.kbky-fold>summary{display:flex;align-items:center;gap:12px;min-height:52px;box-sizing:border-box;padding:10px 16px;cursor:pointer;list-style:none}.kbky-fold>summary::-webkit-details-marker{display:none}.kbky-fold>summary>b{font-weight:600}.kbky-fold>summary>span{flex:1;min-width:0;text-align:end;font-size:13px;color:var(--dsw-alias-label-secondary,#666)}.kbky-fold[open]>summary>svg{transform:rotate(90deg)}',
        '.kbky-foldb{display:flex;flex-direction:column;gap:14px;padding:4px 16px 16px}.kbky-lclegend{display:flex;gap:12px;font-size:12.5px;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-lcbars{display:flex;align-items:flex-end;gap:10px;height:118px;padding-top:4px}.kbky-lcbar>.kbky-lcaxis{order:-1;border-radius:0;animation:none}.kbky-lcaxis{font-size:11.5px;text-align:center;padding-top:6px;white-space:nowrap;color:var(--dsw-alias-label-secondary,#666)}.kbky-foldb .kbky-lcagents{padding:0;border:0;font-size:13px}.kbky-foldb .kbky-glabel{display:none}',
        '.kbky-back{position:fixed;inset:0;z-index:60;display:flex;justify-content:flex-end;background:var(--dsw-alias-bg-mask,rgba(0,0,0,.4));animation:kbky-fade .2s ease-out}',
        '.kbky-side{box-sizing:border-box;width:100%;max-width:470px;height:100%;overflow:auto;overscroll-behavior:contain;padding:18px 22px calc(28px + var(--kb-sab,env(safe-area-inset-bottom,0px)));background:var(--dsw-alias-bg-base,var(--dsw-alias-bg-layer-1,#fff));color:var(--dsw-alias-label-primary,#222);border-inline-start:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));box-shadow:-20px 0 50px var(--dsw-alias-shadow-l2,rgba(0,0,0,.25));animation:kbky-slide .24s cubic-bezier(.32,.72,0,1)}',
        '@keyframes kbky-slide{from{transform:translateX(40px);opacity:0}}@keyframes kbky-fade{from{opacity:0}}',
        '@media (prefers-reduced-motion:reduce){.kbky-back,.kbky-side{animation:none}.kbky-btn,.kbky-item,.kbky-choice,.kbky-x{transition:none}}',
        '.kbky-sideh{display:flex;align-items:center;gap:8px;margin-bottom:16px}.kbky-sideh h2{flex:1;min-width:0;margin:0;font-size:17px;font-weight:600;line-height:1.3}.kbky-x{display:grid;place-items:center;flex:none;width:40px;height:40px;border:0;border-radius:10px;background:none;color:inherit;cursor:pointer}.kbky-sideh>.kbky-x:first-child{margin-inline-start:-10px}',
        '.kbky-lcdetail{display:flex;flex-direction:column;gap:16px;min-width:0}.kbky-lctop{display:flex;align-items:center;flex-wrap:wrap;gap:10px 14px}.kbky-steph{margin:0;font-size:15.5px;font-weight:600}',
        '.kbky-side .kbky-collist>*+*{border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2))}.kbky-side .kbky-collist:empty{display:none}.kbky-side .kbky-collist .kbky-panel{margin:0;border-radius:0}',
        '.kbky-side .kbky-does{padding:0;background:none}.kbky-side .kbky-pbody{flex-direction:column}.kbky-side .kbky-pqr{align-self:center}',
        '.kbky-lcadv>summary{cursor:pointer;font-size:13px;color:var(--dsw-alias-label-secondary,#666)}.kbky-hide{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}',
        '.kbky-prog{display:flex;gap:6px}.kbky-prog i{flex:1;height:4px;border-radius:2px;background:var(--dsw-alias-border-l2,rgba(127,127,127,.3))}.kbky-prog i.on{background:var(--kb-selector-confirm,#cb461b)}',
        '.kbky-said{display:flex;align-items:center;gap:8px;margin:0;color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#16a34a) 60%,var(--dsw-alias-label-primary,#222))}',
        '.kbky-pick{display:flex;flex-direction:column;gap:12px}.kbky-pick .kbky-radio{gap:12px}.kbky-pick .kbky-radio .kbky-ta{flex:1}.kbky-pick .kbky-radios{max-height:min(420px,52vh);overflow:auto}.kbky-pick .kbky-radio{flex:none}',
        '.kbky-lcadd,.kbky-choices{display:flex;flex-direction:column;gap:20px}.kbky-choices{gap:10px}.kbky-items{display:flex;flex-direction:column;gap:8px}.kbky-items>.kbky-glabel{margin:0}',
        '.kbky-item{display:flex;align-items:center;gap:13px;min-height:62px;padding:10px 13px;border-radius:12px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-bg-layer-2,transparent);color:inherit;font:inherit;text-align:start;cursor:pointer}.kbky-item b{font-weight:600}.kbky-lcstate{flex:none;max-width:45%;font-size:12px}',
        '.kbky-lcsoon{display:flex;align-items:center;flex-wrap:wrap;gap:4px 10px;margin:0;font-size:12.5px;color:var(--dsw-alias-label-secondary,#666)}.kbky-lcsoon span{display:inline-flex;align-items:center;gap:5px}',
        '.kbky-choice{display:block;padding:15px;border-radius:14px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));background:var(--dsw-alias-bg-layer-2,transparent);color:inherit;font:inherit;text-align:start;cursor:pointer}.kbky-choice:disabled{opacity:.6;cursor:default}.kbky-choice ul{margin:8px 0 0;padding-inline-start:18px;font-size:13px;line-height:1.55;color:var(--dsw-alias-label-secondary,#666)}.kbky-choiceh{display:flex;align-items:baseline;justify-content:space-between;gap:10px}.kbky-choiceh>b{font-size:15px;font-weight:600}.kbky-choiceh>span{font-size:12.5px;font-weight:600;color:color-mix(in srgb,var(--dsw-alias-state-success-primary,#16a34a) 60%,var(--dsw-alias-label-primary,#222))}',
        '.kbky-lcorder{display:flex;flex-direction:column;align-items:flex-start;gap:14px}.kbky-lcorder>p{margin:0;line-height:1.5}',
        // The phone shell re-lays every settings row on its own (kybernos-mobile, !important): the head, the panel's title bar and its name line keep theirs. `:not(#_)` only outranks it.
        '@media (max-width:760px){.kbky-chead:not(#_){display:flex!important;flex-direction:column;align-items:stretch!important;gap:12px!important}.kbky-chead:not(#_)>div{display:block!important;flex:none!important}.kbky-chead:not(#_)>.kbky-btn{width:100%}.kbky-sideh:not(#_){flex-wrap:nowrap!important}.kbky-sideh:not(#_) h2{min-width:0!important}.kbky-lctop:not(#_){display:grid;grid-template-columns:auto minmax(0,1fr)}.kbky-lctop:not(#_)>*{min-width:0!important}.kbky-lctop:not(#_)>.kbky-st{grid-column:2}}',
        '@media (max-width:640px){.kbky-lcth{display:none}.kbky-lcrow{grid-template-columns:minmax(0,1fr) auto;gap:8px 12px}.kbky-lcitem:nth-child(2){border-top:0}.kbky-lcrow>svg{display:none}.kbky-lcmain{grid-column:1/3}.kbky-lcwho{padding-inline-start:47px}.kbky-side{max-width:none;border:0;padding-inline:16px}.kbky-fold>summary{flex-wrap:wrap;gap:2px 12px}.kbky-fold>summary>span{order:3;flex:1 0 100%;text-align:start}.kbky-fold>summary>b{flex:1}}',
        '.kbky-asks{align-self:flex-start;padding:3px 10px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.35));font-size:12px;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-group{display:flex;flex-direction:column;gap:6px;min-width:0}',
        '.kbky-glabel{margin:4px 12px 0;font-size:13px;font-weight:400;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-col .kbky-collist,.kbky-radios{display:flex;flex-direction:column;border-radius:16px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2));background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));overflow:hidden}',
        '.kbky-col .kbky-collist .kbky-crow{grid-template-columns:minmax(0,1fr) auto;padding:10px 16px;min-height:56px}',
        '.kbky-col .kbky-collist .kbky-crow>.kbky-mark{display:none}',
        '.kbky-col .kbky-collist .kbky-crow span.warn{color:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#e5a13a) 75%,var(--dsw-alias-label-primary,#222))}',
        '.kbky-unlink{align-self:flex-start;min-height:28px}',
        '.kbky-reconnect{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:999px;background:var(--dsw-alias-state-warn-primary,#e5a13a);color:var(--kb-on-warn,#1b1408);font-weight:600;text-decoration:none}',
        '.kbky-radio{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:56px;padding:10px 16px;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}',
        '.kbky-radio+.kbky-radio{border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2))}',
        '.kbky-radio .kbky-ta{display:flex;flex-direction:column;align-items:flex-start;gap:2px}.kbky-radio .kbky-ta b{font-weight:500}',
        '.kbky-radio .kbky-ta>span{font-size:12.5px;color:var(--dsw-alias-label-secondary,#666)}',
        '.kbky-radio .kbky-dot{flex:none;width:18px;height:18px;border-radius:50%;border:2px solid var(--dsw-alias-border-l3,rgba(127,127,127,.55))}',
        '.kbky-radio[aria-checked="true"] .kbky-dot{border-color:var(--dsw-alias-brand-primary,#4a7bd0);background:radial-gradient(circle,var(--dsw-alias-brand-primary,#4a7bd0) 0 4px,transparent 5px)}',
        '.kbky-radio:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4a7bd0);outline-offset:-2px}',
        '.kbky-col>.kbky-does{display:block;padding:4px 12px;border:0;background:none;line-height:1.6}',
        '.kbky-col>.kbky-does>b::after{content:" · "}.kbky-col>.kbky-does>span::after{content:"\\A";white-space:pre}',
        '.kbky-n{display:none}',
        '@media (max-width:760px){.kbky-w{display:none!important}span.kbky-n{display:inline}ol.kbky-n{display:flex}.kbky-panel .kbky-pbody{display:flex;flex-direction:column-reverse;align-items:stretch}.kbky-panel .kbky-pbody:not(.open) .kbky-pqr,.kbky-panel .kbky-pbody:not(.open) .kbky-openapp{display:none}.kbky-panel .kbky-pqr{align-self:center}.kbky-panel ol.kbky-n{flex-direction:column;gap:10px}.kbky-panel ol.kbky-n li{align-items:center}.kbky-panel .kbky-actions{flex-direction:column;align-items:stretch;gap:8px}.kbky-panel .kbky-actions>*{min-height:44px;justify-content:center;text-align:center}.kbky-panel .kbky-actions>.kbky-leftline{order:2;min-height:0}.kbky-panel .kbky-actions>button.kbky-link{order:3}.kbky-panel .kbky-pcol>.kbky-link{min-height:44px;align-self:center}}',
        'html[data-kb-kaby-broken] [class*="navList"] [data-kb-t="kybernos connect"]::after{content:"";flex:none;width:8px;height:8px;margin-inline-start:auto;border-radius:50%;background:var(--dsw-alias-state-warn-primary,#e5a13a)}',
        // A device waiting for « Allow » (kybernos-mobile sets the attribute): the same dot, in the alert colour, on the row of this page.
        'html[data-kb-pair-pending] [class*="navList"] [data-kb-t="kybernos connect"]::after{content:"";flex:none;width:8px;height:8px;margin-inline-start:auto;border-radius:50%;background:var(--dsw-alias-state-error-primary,#e5484d)}',
      ].join('\n')

      const TYPE_ID = 'kybernos-kyber'
      const SLOT_PAGE = 'main.kybernos-kyber'
      const KIND = 'kybernos-kyber'
      const SLOT_PANE = 'sidebar.right.pane.tab'
      const SLOT_DOCK = 'conversation.input.dock'
      const STYLE_ID = 'kybernos-kyber-styles'
      let CTX = null

      return {
        name: 'kybernos-kyber',
        // `sidebarRightTabs` must be declared: ui-sidebar-right provides it, and without this `apply` could run before.
        inject: ['slots', 'sidebarRightTabs', 'sessions', 'workspaces', 'uiWorkspace'],
        __test: { ownTokenIn, lcName, lcSub, lcStatus, lcRows, lcOpen, lcDraft, lc0, lcKindWord, lcSeries, lcByAgent, lcFilter, LC_PER, inKabyApp, inKabyMode, shellReady, KABY_APP_PATH, askFirst, ASK_PRESET, S, L, kt, derive, pairingFace, clock, whereOf, whereView, cloudChoices, pickWhere, remoteFace, computerFace, CSS, TYPE_ID, KIND, state, BRAND, NAME, views: { LocalConnect, StatusList, Pane, ChannelsColumn, ComputerBlock, ChannelPanel, KybyWatch, ConnectPage, Page }, actions: { load, pairStart, pairPoll, pairCancel, unlink, setComputer, setWhere, computerAction, telegramSwitch, whatsappSwitch, channelSwitch, telegramRow, whatsappRow, settle, readSessionPointer }, listeners },
        apply (ctx) {
          CTX = ctx
          // The plugin is applied again when a service it asks for comes back: the new scope replaces the sheet, and the old scope's
          // cleanup then removes only the element IT made.
          ctx.effect(() => {
            const old = document.getElementById(STYLE_ID)
            if (old) old.remove()
            const el = document.createElement('style')
            el.id = STYLE_ID
            el.setAttribute('data-plugin', '@local/kybernos-kyber')
            el.textContent = CSS
            document.head.appendChild(el)
            return () => { el.remove() }
          }, 'kybernos-kyber: styles')

          // The phone's Kaby app (a frame of kybernos-mobile's /__kb/kaby/ page) opens on Kaby's conversation.
          ctx.effect(() => openKabyApp(), 'kybernos-kyber: Kaby app on the phone')

          // the tab type: it shows in the sidebar's « + » guide, and opens like any other tab
          // The icon of this tab in the « Start » picker of the right sidebar: the engine draws a grey cube for a type that gives none, and nine tabs of the suite looked the same (V-25).
          // A line icon in the ink of the picker, one per plugin; the engine calls it as a component with { size, className }.
          // KB-TABICON-BEGIN
          const KB_TAB_ICON = (props) => { const px = (props !== null && props !== undefined && typeof props.size === 'number') ? props.size : 22; return React.createElement('svg', { width: px, height: px, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', className: (props !== null && props !== undefined) ? props.className : undefined }, ['M12 8V4H8', 'M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z', 'M2 14h2', 'M20 14h2', 'M15 13v2', 'M9 13v2'].map((d, i) => React.createElement('path', { key: i, d }))) }
          // KB-TABICON-END
          let registre = null
          try { registre = ctx.get('sidebarRightTabs') } catch (e) { registre = null }
          if (registre && typeof registre.register === 'function') {
            ctx.effect(() => registre.register({
              id: TYPE_ID,
              kind: KIND,
              title: () => L('title'),
              // Hidden from the right-hand Start pane shortcuts (user request: not relevant there).
              guide: [],
            }), 'kybernos-kyber: sidebar tab type')
          }
          slotsRef = ctx.slots
          // the page: the child slot the core's menu row opens
          ctx.effect(() => ctx.slots.inject(SLOT_PAGE, () => ctx.slots.register({ name: SLOT_PAGE }, () => { try { return h(Page) } catch (e) { return null } })), 'kybernos-kyber: page')
          // Kaby's state is read while a chat is on screen (the composer dock is mounted there); nothing is drawn in it.
          ctx.effect(() => ctx.slots.inject(SLOT_DOCK, () => ctx.slots.register(
            { name: SLOT_DOCK, id: 'kybernos-kyby-watch', order: 5 },
            () => { try { return h(KybyWatch) } catch (e) { return null } }
          )), 'kybernos-kyber: state read while a chat is open')
          ctx.effect(() => ctx.slots.inject('settings.section', () => ctx.slots.register(
            { name: 'settings.section', id: 'kybernos-kyber', order: 46, label: () => L('connectPage') },
            () => { try { return h(ConnectPage) } catch (e) { return null } }
          )), 'kybernos-kyber: Settings › Kybernos Connect')
          ctx.effect(() => ctx.slots.inject(SLOT_PANE, () => ctx.slots.register(
            { name: SLOT_PANE, key: TYPE_ID },
            () => { try { return h(Pane) } catch (e) { return null } }
          )), 'kybernos-kyber: tab body')

          // Browser-side Connect seam (V6-B1): local-connections.mjs only publishes this Symbol on the Node host, so browser sheets (Kaby / Agent Teams) read undefined without it.
          const CONNECT_SEAM = Symbol.for('kybernos.connect')
          const connectSeam = {
            version: 1,
            async list () {
              const r = await fetch(LC_ROUTE, { credentials: 'same-origin' })
              const j = await r.json().catch(() => null)
              if (!r.ok || j === null || j.ok !== true || !Array.isArray(j.list)) {
                throw new Error((j && typeof j.error === 'string' && j.error !== '') ? j.error : 'HTTP ' + r.status)
              }
              return j.list.map((c) => ({
                id: c.id,
                kind: c.kind,
                label: c.kind === 'telegram' ? (typeof c.bot === 'string' && c.bot !== '' ? '@' + c.bot : '') : (typeof c.me === 'string' ? c.me : ''),
                agent: typeof c.agent === 'string' && c.agent !== '' ? c.agent : 'kaby',
              }))
            },
            /** Opens « New connection » on this page, for that agent: the caller then shows Settings › Kybernos Connect. */
            add (agent) { lcOpen('new', { from: typeof agent === 'string' ? agent : '' }) },
            async setAgent (id, agent) {
              const r = await fetch(LC_ROUTE, {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ id: String(id), agent: String(agent) }),
              })
              const j = await r.json().catch(() => null)
              if (!r.ok || j === null || j.ok !== true) {
                return { ok: false, error: (j && typeof j.error === 'string' && j.error !== '') ? j.error : 'HTTP ' + r.status }
              }
              return { ok: true }
            },
          }
          ctx.effect(() => {
            try { globalThis[CONNECT_SEAM] = connectSeam } catch (e) { /* read-only global */ }
            return () => { try { if (globalThis[CONNECT_SEAM] === connectSeam) delete globalThis[CONNECT_SEAM] } catch (e) { /* gone */ } }
          }, 'kybernos-kyber: browser connect seam')

          try {
            window.__KB_KYBER__ = {
              /** What the page shows now (diagnostics, live checks). */
              state () { return { loading: state.loading, view: state.view, at: state.at, pairing: state.pairing === null ? null : { state: state.pairing.state, error: state.pairing.error || '' }, kybySid: state.kybySid, openFailed: state.openFailed, openError: state.openError } },
              /** Opens Kaby's native conversation (the sidebar row calls this). False when it could not be opened. */
              openChat () { return openChat() },
              /** Whether `sid` is Kaby's own chat (the new-chat cards stay out of it). */
              isKybySession (sid) { return typeof sid === 'string' && sid !== '' && sid === state.kybySid },
              /** The block of Settings › Kybernos Connect (a component). */
              ChannelsColumn,
              /** The assistant's name, for the words of the screen around that column. */
              name: NAME,
              /** Reads the state again (live checks drive the page's answers; a person has the refresh button of the tab). */
              refresh () { return load() },
              /** Where {NAME} works, as data for another page (Settings › Kaby draws its own select): `local` or not, the cloud computers offered, the one picked, the state of the linked one. Null until the account has answered. */
              where () { return whereView() },
              /** Picks a computer the way the select of the Kybernos Connect page does: `local`, or the id of a cloud computer. */
              pickWhere (value) { pickWhere(String(value)) },
              /** Hears every change of the state; returns the function that stops listening. */
              subscribe (fn) { if (typeof fn !== 'function') return () => {}; listeners.add(fn); return () => { listeners.delete(fn) } },
              /** Opens the tab, the same call the sidebar's « + » guide makes. False when no chat is on screen. */
              open () {
                try {
                  const sb = CTX && CTX.get('sidebarRight')
                  if (sb && typeof sb.openTab === 'function') { sb.openTab(KIND, {}); return true }
                } catch (e) { /* no chat on screen */ }
                return false
              },
            }
          } catch (e) { /* no window */ }
        },
      }
    } catch (error) {
      try { console.error('[kybernos-kyber] load failed — plugin disabled, GUI preserved', error) } catch (e) { /* no console */ }
      return { apply () { /* disabled after a load error */ } }
    }
  },
})
