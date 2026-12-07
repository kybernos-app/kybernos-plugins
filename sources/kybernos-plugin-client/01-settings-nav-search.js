// ── Settings nav: which title each cell stands for, whatever the language (<kb-nav-titles>) ──
// The organiser below groups, orders and draws the icon of each Settings cell by its TITLE, normalised: it knows the French and English
// titles and a few Spanish ones. Under any other translated language no title matched, so the menu lost its groups, its order and
// its icons (« the language moves the menus »). Each cell is rendered by React with a KEY that is the id of the section it stands for
// (« general », « kybernos-theme », « kybernos-language »…), the same in every language: that key, read from the cell's fiber, names the
// title the organiser knows. A cell with no known key (a section added later, React internals that moved) keeps its drawn title.
const KB_NAV_KEYS = {
  general: 'general', 'kybernos-theme': 'theme', 'kybernos-language': 'language', 'kybernos-memory': 'memory & lessons', models: 'models',
  'kybernos-maintenance': 'about', 'kybernos-servers': 'servers', 'kybernos-auto-page': 'auto routing', 'kybernos-websearch-page': 'web search',
  plugins: 'built-in plugins', 'kybernos-atlas': 'atlas', 'kybernos-models': 'ai provider and models',
  'agent-presets': 'agent presets', voice: 'voice', 'kybernos-slash': 'commands', 'kybernos-ollama': 'ollama local models',
  'kybernos-suite': 'kybernos suite', 'kybernos-tools': 'tools', 'kybernos-workers': 'workers', 'kybernos-call': 'audio & video calls', 'kybernos-kaby-customisation': 'kaby',
  // The pages the Suite's bundles add (their section id is the cell's key in every language).
  'kybernos-usage': 'usage', 'kybernos-pulse': 'widget', 'kybernos-log': 'activity log', 'kybernos-automations': 'automations', 'kybernos-skills': 'skills', 'kybernos-skills-learned': 'learned skills', 'kybernos-composio': 'connectors', 'kybernos-free-llms': 'free llms',
  // Remote control (kybernos-mobile) and Kybernos Connect (kybernos-kyber), one page each.
  'kybernos-mobile': 'remote control', 'kybernos-kyber': 'kybernos connect',
  // The themes listing's Settings entrance (A7, M2): « Modèles » / « Templates » is drawn from the label; the title the menu knows is 'templates' (the icon and the search index read it).
  'kybernos-themes-market': 'templates',
  // The account's two pages, kybernos-cloud's sections.
  'kybernos-my-account': 'my account', 'kybernos-referral': 'referral',
  // The Kaby MCP page (kybernos-door): connects an assistant on this computer to Kaby.
  'kybernos-door': 'kaby mcp',
  // The local vault of logins, API keys and cards (kybernos-vault).
  'kybernos-vault': 'vault',
  // The local document knowledge base and Markdown wiki (kybernos-knowledge).
  'kybernos-knowledge': 'knowledge base',
  // DSH's own QR / private-link sign-in page, new in 0.2.3-alpha.2: it goes under Devices & cloud, not loose between General and the folds.
  'remote-connection': 'remote connection',
}
// Inside the phone app the Mobile bundle draws « The Kybernos app » under the key of « Remote control ».
const KB_NAV_KEYS_APP = { 'kybernos-mobile': 'kybernos app' }
const kbNavInApp = () => { try { return /\bKybernosHost\/\S+ \((?:ios|android)\)/.test(String(navigator.userAgent)) } catch (e) { return false } }
/** The React key of a nav cell, or null (never throws: the internals are not ours). */
const kbNavKeyOf = (el) => {
  try {
    const name = Object.keys(el).find((x) => x.indexOf('__reactFiber$') === 0)
    const key = name === undefined ? null : el[name].key
    return typeof key === 'string' ? key : null
  } catch (e) { return null }
}
/** texts: the normalised titles as drawn now; keys: the cells' React keys (null when unreadable). */
const kbNavTitles = (texts, keys) => texts.map((t, i) => {
  const key = keys[i]
  if (typeof key !== 'string') return t
  if (Object.prototype.hasOwnProperty.call(KB_NAV_KEYS_APP, key) && kbNavInApp()) return KB_NAV_KEYS_APP[key]
  return Object.prototype.hasOwnProperty.call(KB_NAV_KEYS, key) ? KB_NAV_KEYS[key] : t
})
// </kb-nav-titles>

// ── The groups of the Settings menu: which one is open (<kb-settings-fold>) ──
// Every group but General is a fold, and ONE is open at a time (an accordion: nine rows and one group fit a window, thirty do not). It opens
// by itself when the person LANDS on a page inside it (a deep link, a help pointer, a search result, a click on a row of the Suite: the cell is
// clicked while hidden, and the page changes) and that is remembered, like any choice. Staying on such a page does not fight a person who shuts
// the group on purpose. While a search runs the groups with a match open on their own, apart from this.
//   stored: the group the person left open (its id, '' for none, null for never chose); active: the id of the group the open page is in (null
//   for General or an unknown page); changed: it is not the page that was open at the last look.   Returns { open, remember }.
const kbGroupNext = (state) => {
  const landed = state.active !== null && state.changed === true && state.active !== state.stored
  return { open: landed ? state.active : (state.stored === undefined ? null : state.stored), remember: landed }
}
// </kb-settings-fold>

// ── Search in the Settings (<kb-settings-search>) ──
// The old search read the titles of the pages and nothing else: « dark », « font », « api key » found nothing and said nothing. This one
// reads what is on the pages too: the settings, their descriptions, the words of their switches, and the words people use for them (French,
// English, Spanish), and it forgives a typo. Plain functions: no DOM, no React, so a test runs them alone.
// INDEX rows: [page, tab or section, label, description, words of the control, related words, same-setting key, text to go to]. `page` is the key the
// organiser knows the page by (KB_NAV_KEYS). The last field is the text to scroll to when the page does not draw the label itself (a label that
// carries a number, the heading of a page that is one setting): it defaults to the label. Labels and descriptions are what the page SHOWS, word for word (a test of the real page, scripts/
// check-settings-search-live.mjs, opens every page and looks for them); a description we are not sure of is left empty, never paraphrased.
const KB_SS_MODE = 'light dark system'
const KB_SS_INDEX = [
  ['general', 'Behaviour', 'Name each chat when it ends', 'On: when a work session ends, the chat gets a short title that says what was done, and an icon that fits.', 'yes no', 'titre automatique renommer nommer conversation chat icone rename titulo'],
  ['general', '', 'Permission', 'Choose the default permission mode for new sessions', 'full access', 'autorisation droits acces complet securite confirmer sandbox permisos'],
  ['general', '', 'Language', 'Manage languages and translations here', '', 'langue idioma traduction francais espanol interface'],
  ['general', '', 'Appearance', '', KB_SS_MODE, 'mode sombre mode clair nuit jour systeme apparence modo oscuro', 'mode'],
  ['general', '', 'Font size', 'Only affects conversation content', '', 'police taille du texte typographie zoom agrandir lisibilite caracteres letra tamano menu', 'fs'],
  ['general', '', 'Work details', 'Choose how much detail to show for tool calls', 'detailed', 'appels outils details verbosite tool calls'],
  ['general', '', 'When to Collapse Work Details', 'Choose when to automatically collapse work details', 'on completion', 'replier plier masquer reduire'],
  ['general', '', 'Show coding view', 'Shows trajectory, code diffs, and all Agent presets', '', 'diff code vue developpeur trajectoire'],
  ['general', '', 'Keyboard shortcuts', 'View and edit available shortcuts and input actions', 'edit shortcuts', 'raccourcis clavier touches hotkeys atajos'],
  ['general', '', 'Send behavior while busy', 'What Enter and the Send button do while the agent is running; Cmd/Ctrl+Enter uses the other behavior', 'queue', 'entree envoyer file attente pendant execution enter'],
  ['general', '', 'Performance & usage', 'Choose how much performance and usage information to show', 'compact', 'performance utilisation tokens compteur affichage rendimiento'],


  ['theme', 'Essentials', 'Appearance', 'Pick the light or dark mode, then a ready-made theme.', KB_SS_MODE, 'mode sombre mode clair nuit jour systeme apparence modo oscuro', 'mode'],
  ['theme', 'Essentials', 'Theme', 'A theme sets the colors; it can also keep the font, the corners and the menu icons.', 'dsh default deep blue aurora nebula amber oled midnight paper clean light neutral violet rose ember', 'palette couleurs preset sombre noir oled nuit clair dark light papier tema'],
  ['theme', 'Essentials', 'Font', 'Choose the interface font; search filters the families.', '', 'police typographie caracteres letra'],
  ['theme', 'Glass and background', 'Glass blur', '', '', 'flou verre depoli transparence effet'],
  ['theme', 'Glass and background', 'Background image', 'Fine adjustments for the chosen background.', '', 'fond ecran arriere plan image wallpaper fondo'],
  ['theme', 'Glass and background', 'Sidebar transparency', '', '', 'barre laterale menu transparence'],
  ['theme', 'Colors', 'Accent color', 'Text colors are recalculated to stay readable.', '', 'couleur accent principale teinte boutons'],
  ['theme', 'Colors', 'Detailed colors', 'Change one color of the current mode: contrast is recalculated right away.', '', 'jetons tokens variables css couleurs avance'],
  ['theme', 'Text and shape', 'Text size', '', '', 'police taille du texte typographie zoom agrandir lisibilite caracteres letra tamano menu', 'fs'],
  ['theme', 'Text and shape', 'Ligatures', '', '', 'police typographie lettres'],
  ['theme', 'Text and shape', 'Radii', 'Rounding of buttons, cards and panels.', 'sharp standard soft', 'arrondis coins bords angles rayon radius'],
  ['theme', 'Animation', 'Thinking animation', 'What animates at the bottom of the chat while the agent works.', '', 'animation chargement reflexion attente loader'],
  ['theme', 'Icons', 'Menu icons', 'How the sidebar entries are drawn: grey at rest, in colour on the open page.', 'classic flat duotone', 'icones menu barre laterale style'],
  ['theme', 'Accessibility', 'Contrast', 'Legibility of text and borders.', 'standard enhanced maximum', 'contraste lisibilite malvoyant vision'],
  ['theme', 'Accessibility', 'Reduce animations', '', '', 'reduire animations mouvement motion vestibulaire'],
  ['theme', 'Accessibility', 'Focus ring', 'Visible when you navigate by keyboard: try Tab.', 'accent double thick', 'focus clavier navigation tab anneau contour'],
  ['theme', 'Accessibility', '44 px targets', '', '', 'cibles tactiles grandes zones tactile touch'],
  ['theme', 'Accessibility', 'Link underlining', '', '', 'liens soulignes'],
  ['theme', 'Accessibility', 'Color-blind palette', '', '', 'daltonisme daltonien couleurs'],

  ['language', '', 'Interface language', 'Choose the language of the interface. Texts that aren’t translated yet stay in English.', '', 'langue idioma traduction francais espanol deutsch', '', 'Language'],
  ['language', '', 'Add a language', 'Open “Add a language” and pick one from the ISO list.', '', 'ajouter langue traduire nouvelle'],

  ['memory & lessons', '', 'Memories', '', '', 'memoire souvenirs faits personnels retenir apprentissage memoria contexte'],
  ['memory & lessons', '', 'Lessons learned', '', '', 'lecons apprentissage corrections erreurs'],
  ['knowledge base', '', 'Indexed collections', 'Local documents indexed as citable passages and a Markdown wiki for Kaby and Front Desk.', 'add a folder re-index search', 'base connaissances documents wiki rag pdf docx csv markdown indexation'],

  ['ai provider and models', '', 'Add provider', '', '', 'cle api api key fournisseur openai anthropic deepseek jeton token ajouter proveedor erreur panne hors service sante health indisponible'],
  ['ai provider and models', '', 'Kybernos Cloud', '', 'manage kybernos cloud', 'compte cloud abonnement forfait'],
  ['auto routing', '', 'Automatic routing', 'On: Auto is used in every session. Off: you turn it on per session, from the model menu in the composer.', '', 'routage automatique choix modele bascule routeur'],
  ['auto routing', '', 'Models Auto may use', 'Only the models you pick below. The list order is the fallback order.', 'all models free models my list', 'secours fallback liste modeles autorises'],
  ['free llms', '', 'Available free models', 'Free models, no account or API key.', 're-check', 'gratuit sans cle opencode gratis'],
  ['kaby mcp', '', 'Connect an assistant', 'Paste a message into Claude Code, Codex or another assistant on this computer: it connects itself to your Kaby.', 'copy the message copy the address copy the token change the token', 'mcp assistant claude code codex brancher connecter outil jeton token adresse serveur agent externe cowork'],
  ['vault', '', 'Logins, API keys and cards', 'Sealed on this computer; the assistant uses them without ever reading them. Showing one asks you to confirm.', 'add a login import a CSV recovery kit', 'coffre mots de passe identifiants cles api cartes bancaires secrets totp 2fa kit de secours'],
  ['ollama local models', '', 'Machine', '', '', 'ram memoire gpu puce materiel processeur', '', 'Machine · measured'],
  ['ollama local models', '', 'Model memory budget', '', '', 'memoire budget ram modele local hors ligne offline', '', 'Model memory budget · estimated'],
  ['ollama local models', '', 'Local engine', '', '', 'moteur ollama local hors ligne offline'],
  ['usage', '', 'Your Kybernos plan', '', '', 'quota limite consommation forfait abonnement jetons facture cuota'],
  ['usage', '', 'Your keys and local models', '', '', 'cout depenses tokens cles consommation'],
  ['widget', '', 'Floating window', 'Always on top of the other windows. Kybernos must stay open in a tab.', '', 'fenetre flottante toujours au dessus widget lanceur picture in picture'],
  ['widget', '', 'Tell me when', 'Something needs me, every run, or never.', '', 'prevenir notification quand echec accord automation terminee alerte'],
  ['widget', '', 'Banners and badge', 'One banner per event. A count on the tab and on the Dock.', '', 'banniere notification badge compteur dock onglet autorisation navigateur'],
  ['widget', '', 'Quiet automations', 'No banner when they finish.', '', 'silencieuse muette automatisation ne plus prevenir'],
  ['activity log', '', 'Family', 'Tick the families to show: model calls, connectors, web search, tools, automatic titles and compactions.', '', 'famille famille filtre journal journal activite modele connecteur recherche web outil titre compactage sonde tokens'],
  ['activity log', '', 'Live', 'Watch the calls arrive as they happen, or search a model, a tool, an error.', '', 'direct live flux temps reel defiler tail recherche modele outil session erreur journal activite envoie'],

  ['agent presets', '', 'Standard mode', 'Work with code, files, and information.', 'ptc creator minimal', 'mode agent persona preajuste'],
  ['kaby', '', 'Name, portrait and voice', 'Give your assistant a name, a portrait and a voice.', 'avatar face image picture', 'nom portrait voix visage image assistant avatar', '', 'Identity'],
  ['workers', '', 'Check all', 'Workers are the coding assistants installed on your computer.', '', 'claude code codex gemini cli assistants code delegation'],
  ['automations', '', 'Pause all automations', 'Nothing fires while this is on.', '', 'pause automatisations taches planifiees cron planificador'],
  ['automations', '', 'Show Kybernos’s own “Automation tasks” list', '', '', 'liste taches automatisation'],
  ['commands', '', 'Commands', 'One template: inserted text, or an inline form.', 'new', 'slash raccourci invite modele message prompt enregistre comando'],

  ['skills', '', 'Index source', 'The default is the Kybernos relay: a read-only copy of the skills.sh index, refreshed about every hour.', 'change', 'source catalogue competences habilidades'],
  ['skills', '', 'Writable folders', 'Skill creation and installs are written only to these folders.', '', 'dossiers installation competences chemin carpetas'],
  ['tools', '', 'Profile', 'Enable experimental capabilities and connect external tools to a Kybernos profile.', '', 'mcp outils experimental profil connexions herramientas'],
  ['connectors', '', 'Composio key', 'Your personal Composio key: it drives this tab and the chat agents.', 'save clear', 'cle api api key gmail slack notion applications integrations clave'],
  ['connectors', '', 'Kybernos Cloud', 'Connections are handled by your Kybernos account: no key to manage, and your accounts follow you across your devices.', 'paid plans', 'compte applications integrations abonnement'],
  ['web search', '', 'Default engine', 'Agents try it first.', 'brave search exa duckduckgo wikipedia', 'moteur de recherche navigateur web internet buscador cle api api key ordre moteurs', '', 'Default'],
  ['web search', '', 'Sites', 'One per line or comma separated. “example.com” keeps only that site.', '', 'domaines sites autorises liste blanche filtre'],

  ['voice', '', 'Composer microphone', 'This plugin’s dictation mic takes the place of the native one, just before Send.', 'kybernos native dsh', 'micro dictee saisie vocale microfono'],
  ['voice', '', 'Read replies aloud as they arrive', '', '', 'lecture voix haute synthese vocale tts lire'],
  ['voice', '', 'Voice engines', '', 'apple say piper supertonic edge tts', 'moteur voix synthese local hors ligne vitesse debit', '', 'Apple say'],
  ['audio & video calls', '', 'Audio & Video Calls', 'Talk live to your assistant, or to a team member, out loud, from any session.', 'check everything', 'appel telephone vocal visio conversation orale llamada'],

  ['servers', '', 'Add a server', '', '', 'serveur servidor equipe team entreprise self hosted reseau adresse address ajouter connecter'],
  ['remote control', '', 'Remote control', '', 'add a phone show the qr allow', 'telephone mobile qr code telecommande smartphone movil remote control controle a distance'],
  ['remote control', '', 'Link a phone', '', '', 'appairer relier telephone scanner code qr smartphone movil', '', 'Link a phone in three steps'],
  ['kybernos connect', '', 'Messaging apps', '', 'telegram whatsapp wechat imessage', 'messagerie canal bot assistant kaby mensajeria'],
  ['kybernos connect', '', 'Kaby’s computer', '', 'this computer cloud computer', 'ordinateur cloud machine ordenador'],
  ['remote control', '', 'Sign in another browser', 'On the same network, with no account: a QR code that opens a private link, or a request to allow.', 'open', 'connexion a distance navigateur qr code lien prive appairage conexion remota login remote connection'],
  ['learned skills', '', 'How much may Kaby do on its own?', 'Three levels: ask me every time, improve its own skills, create and improve.', 'ask me every time improve its own skills create and improve', 'autonomie niveau validation automatique creer ameliorer competences apprises'],
  ['learned skills', '', 'Confidence threshold', 'Kaby acts on its own only when the score reaches this line.', '', 'seuil confiance score ligne arrets durs'],
  ['learned skills', '', 'Audit trail', 'Every creation, improvement, acceptance, refusal and undo, with the score and its parts.', 'open the journal stop and undo the last 7 days', 'journal audit trace annuler arret urgence'],
  ['learned skills', '', 'Tasks you repeat', 'Kaby compares the first message of your chats and tells you when you ask for the same thing again.', 'tell me when i ask for the same thing again', 'taches repetees repetition redemander remarquer'],
  ['learned skills', '', 'Weekly card', 'One card on the home of a new chat, once a week, when something happened.', 'show the weekly card', 'carte hebdomadaire semaine resume apprentissage'],
  ['learned skills', '', 'Sharing with the team', 'Point out a skill that is ready to propose to your team.', 'point out skills that are ready to share', 'partage equipe proposer competence'],

  ['atlas', '', 'Update', 'The Atlas reads your files and plugins only when you ask.', '', 'carte graphe relations projets cartographie mapa'],
  ['kybernos suite', '', 'Check for updates', '', '', 'plugins modules extensions installer catalogue'],
  ['built-in plugins', '', 'Session plugins', 'Inspect the plugins this deployment ships.', '', 'plugins integres extensions moteur'],
  ['about', '', 'Replay welcome', 'Choose your theme, your goal and your starter kit again.', 'replay', 'rejouer accueil bienvenue premiers pas onboarding tutoriel profession bienvenida repetir'],
  ['about', '', 'Check for updates automatically', '', '', 'mise a jour version reseau github npm verification actualizacion'],
  ['about', '', 'Version', '', '', 'licence apache marque numero build', '', 'Engine'],
  // The themes listing (A7): one row, because test-settings-search.mjs:39 requires a row for every page of the menu. The listing itself
  // is drawn from A6's GET /kybernos/themes, so this row finds the page; it holds no setting of its own.
  ['templates', '', 'From a catalogue', 'The trade themes the catalogues you added offer, each with the level the verifier answered.', '', 'themes theme templates template market marketplace install sector packs'],
  // The account's two pages (kybernos-cloud); what they draw needs a signed-in account.
  ['my account', '', 'Plan', '', '', 'formule abonnement usage consommation facturation billing upgrade subscription'],
  ['my account', '', 'Password', '', '', 'mot de passe connexion securite password security'],
  ['my account', '', 'Models', 'The list updates by itself when your plan or your server changes.', 're-import import', 'modeles liste plan reimporter catalogue'],
  ['my account', '', 'Kybernos chats', 'Sends the title and date of your Kybernos chats (never what is said in them) to your Kybernos account, so they appear in the “DSH conversations” list of the web app. Nothing is sent until you confirm.', 'send kybernos chats', 'envoyer chats conversations liste web dsh'],
  ['my account', '', 'Second factor', '', '', 'second facteur double authentification 2fa mfa totp securite security'],
  ['my account', '', 'Devices', 'Where your account is signed in.', '', 'appareils sessions deconnecter navigateur sign out browser'],
  ['my account', '', 'Your data', 'Kept on your Kybernos account.', '', 'exporter supprimer compte donnees rgpd export delete account gdpr data'],
  ['referral', '', 'Your code', '', '', 'parrainage inviter ami lien code invite friend link reward credit'],
  ['referral', '', 'Have a code?', 'If someone gave you a referral code, you can use it here. An account can use one code, once, and only soon after it is created.', '', 'parrainage utiliser saisir redeem referral promo'],
]
// What people call a page, by its key: found by « voix » when the page is called Voice.
const KB_SS_PAGE_KW = {
  'ai provider and models': 'modeles fournisseurs cle api openai provider providers key keys llm gpt claude anthropic openrouter', 'auto routing': 'routage routeur choix modele secours router fallback failover',
  'free llms': 'gratuit gratis', 'kaby mcp': 'mcp assistant claude code codex brancher connecter jeton token', vault: 'coffre mots de passe identifiants secrets cartes password login', 'ollama local models': 'local hors ligne offline gpu on device',
  usage: 'consommation quota forfait cout cost price spend spending money bill billing dollars tokens', 'agent presets': 'agent mode persona',
  workers: 'assistants code delegation cli codex claude gemini', automations: 'planification taches cron schedule scheduler tasks timer recurring reminders',
  commands: 'slash raccourcis prompts saved', skills: 'competences habilidades abilities library',
  'learned skills': 'competences apprises apprentissage confiance seuil autonomie audit journal learning', tools: 'outils mcp backup experimental browser computer use',
  connectors: 'integrations applications gmail slack email mcp composio', 'web search': 'recherche internet moteur navigateur browse brave duckduckgo',
  'memory & lessons': 'memoire memoria souvenirs lecons memories remember notes',
  'knowledge base': 'base connaissances documents wiki rag pdf docx csv markdown',
  atlas: 'carte graphe', voice: 'voix voz micro dictee audio speech sound speaker dictation tts read aloud',
  'audio & video calls': 'appels audio video telephone visio call calls sound camera speaker live setups',
  theme: 'couleurs palette fond police colors style skin import export share reset apparence aspecto mode sombre clair look dark light night system', language: 'langue idioma traduction translate locale french spanish',
  servers: 'serveurs equipe reseau server team enterprise',
  'remote control': 'telephone mobile qr telecommande phone remote controle a distance', 'kybernos connect': 'messagerie telegram whatsapp wechat imessage kaby messaging canal bot', 'remote connection': 'connexion a distance qr navigateur lien prive remote login pairing', 'kybernos suite': 'plugins modules extensions install update restart',
  'activity log': 'journal activite envoie appels modeles connectors web search tools tokens metadata',
  'built-in plugins': 'plugins integres', about: 'a propos version licence mise a jour update restart relaunch',
  'my account': 'compte profil abonnement formule mot de passe appareils profile account sign in', referral: 'parrainage inviter ami code lien invite friend reward'
}
// What the page draws in French: page|label of a row -> [label, description, text to go to when it is not the label]. A row the French menu draws in
// English (DSH's own rows of General, Agent presets, Built-in plugins) is not listed: it keeps its English text, which is what the page shows. A
// description left empty is one we have not seen drawn in French: never paraphrased. The related words stay French/English/Spanish for every language.
const KB_SS_FR = {
  'my account|Models': ['Modèles', 'La liste se met à jour toute seule quand ta formule ou ton serveur change.'],
  'my account|Kybernos chats': ['Chats Kybernos', 'Envoie le titre et la date de tes chats Kybernos (jamais ce qui s’y dit) à ton compte Kybernos, pour qu’ils apparaissent dans la liste « Conversations DSH » de l’app web. Rien ne part avant que tu confirmes.'],
  'about|Replay welcome': ['Rejouer l’accueil', 'Choisis de nouveau ton thème, ton but et ton kit de départ.'],
  'general|Name each chat when it ends': ['Nommer chaque conversation à sa fin', 'Activé : quand une session de travail se termine, la conversation reçoit un titre court qui dit ce qui a été fait, et une icône qui lui va.'],
  'general|Language': ['Language', 'Gérer les langues et les traductions ici'],
  'theme|Appearance': ['Apparence', 'Choisis le mode clair ou sombre, puis un thème prêt à l’emploi.'],
  'theme|Theme': ['Thème', 'Un thème règle les couleurs ; il peut aussi retenir la police, les coins et les icônes du menu.'],
  'theme|Font': ['Police', 'Choisis la police de l’interface ; la recherche filtre les familles.'],
  'theme|Glass blur': ['Flou du verre', ''],
  'theme|Background image': ['Image de fond', 'Réglages fins du fond choisi.'],
  'theme|Sidebar transparency': ['Transparence de la barre latérale', ''],
  'theme|Accent color': ['Couleur d’accent', 'Les couleurs de texte sont recalculées pour rester lisibles.'],
  'theme|Detailed colors': ['Couleurs en détail', 'Change une couleur du mode en cours : le contraste est recalculé aussitôt.'],
  'theme|Text size': ['Taille du texte', ''],
  'theme|Ligatures': ['Ligatures', ''],
  'theme|Radii': ['Rayons', 'Arrondi des boutons, cartes et panneaux.'],
  'theme|Thinking animation': ['Animation de réflexion', 'Ce qui s’anime en bas du chat pendant que l’agent travaille.'],
  'theme|Menu icons': ['Icônes du menu', 'Le dessin des entrées de la barre latérale : gris au repos, en couleur sur la page ouverte.'],
  'theme|Contrast': ['Contraste', 'Lisibilité des textes et des bordures.'],
  'theme|Reduce animations': ['Réduire les animations', ''],
  'theme|Focus ring': ['Anneau de focus', 'Visible quand tu navigues au clavier : essaie Tab.'],
  'theme|44 px targets': ['Cibles de 44 px', ''],
  'theme|Link underlining': ['Soulignement des liens', ''],
  'theme|Color-blind palette': ['Palette daltonisme', ''],
  'language|Interface language': ['Langue', 'Choisis la langue de l’interface. Les textes pas encore traduits restent en anglais.', 'Langue'],
  'language|Add a language': ['Ajouter une langue', 'Ouvre « Ajouter une langue » et choisis-en une dans la liste ISO.'],
  'memory & lessons|Memories': ['Souvenirs', ''],
  'memory & lessons|Lessons learned': ['Leçons apprises', ''],
  'my account|Plan': ['Formule', ''],
  'my account|Password': ['Mot de passe', ''],
  'my account|Second factor': ['Second facteur', ''],
  'my account|Devices': ['Appareils', 'Là où ton compte est connecté.'],
  'my account|Your data': ['Tes données', 'Gardées sur ton compte Kybernos.'],
  'referral|Your code': ['Ton code', ''],
  'referral|Have a code?': ['Tu as un code ?', 'Si quelqu’un t’a donné un code de parrainage, utilise-le ici. Un compte peut en utiliser un seul, une seule fois, et seulement peu après sa création.'],
  'ai provider and models|Add provider': ['Ajouter un fournisseur', ''],
  'ai provider and models|Kybernos Cloud': ['Kybernos Cloud', ''],
  'auto routing|Automatic routing': ['Routage automatique', 'Activé : Auto sert dans toutes les sessions. Désactivé : tu l’actives session par session, depuis le menu du modèle dans le composer.'],
  'auto routing|Models Auto may use': ['Modèles qu’Auto peut utiliser', 'Seulement les modèles que tu choisis ci-dessous. L’ordre de la liste est l’ordre de repli.'],
  'free llms|Available free models': ['Modèles gratuits disponibles', 'Des modèles gratuits, sans compte ni clé API.'],
  'kaby mcp|Connect an assistant': ['Brancher un assistant', 'Colle un message dans Claude Code, Codex ou un autre assistant de cet ordinateur : il se branche tout seul à ton Kaby.'],
  'vault|Logins, API keys and cards': ['Identifiants, clés d’API et cartes', 'Chiffrés sur cet ordinateur ; l’assistant s’en sert sans jamais les lire. Pour en afficher un, tu confirmes que c’est toi.'],
  'knowledge base|Indexed collections': ['Collections indexées', 'Documents locaux indexés en passages citables et wiki Markdown pour Kaby et l’Accueil client.'],
  'ollama local models|Machine': ['Machine', '', 'Machine · mesurée'],
  'ollama local models|Model memory budget': ['Budget mémoire modèle', '', 'Budget mémoire modèle · estimé'],
  'ollama local models|Local engine': ['Moteur local', ''],
  'usage|Your Kybernos plan': ['Ton plan Kybernos', ''],
  'usage|Your keys and local models': ['Tes clés et modèles locaux', ''],
  'widget|Floating window': ['Fenêtre flottante', 'Toujours au-dessus des autres fenêtres. Kybernos doit rester ouvert dans un onglet.'],
  'widget|Tell me when': ['Prévenir', 'Quand quelque chose m’attend, à chaque run, ou jamais.'],
  'widget|Banners and badge': ['Bannières et badge', 'Une bannière par événement. Un nombre sur l’onglet et sur le Dock.'],
  'widget|Quiet automations': ['Automatisations silencieuses', 'Sans bannière quand elles finissent.'],
  'activity log|Family': ['Famille', 'Coche les familles à afficher : appels modèle, connecteurs, recherche web, outils, titres automatiques et compactages.'],
  'activity log|Live': ['En direct', 'Regarde les appels arriver au fil de l’eau, ou cherche un modèle, un outil, une erreur.'],
  'kaby|Name, portrait and voice': ['Nom, portrait et voix', 'Donne à ton assistant un nom, un portrait et une voix.', 'Identité'],
  'workers|Check all': ['Tout vérifier', 'Les workers sont les assistants de code installés sur ton ordinateur.'],
  'automations|Pause all automations': ['Mettre toutes les automatisations en pause', 'Rien ne se déclenche tant que c’est activé.'],
  'automations|Show Kybernos’s own “Automation tasks” list': ['Afficher la liste « Automation tasks » de Kybernos', ''],
  'commands|Commands': ['Commandes', 'Un même modèle : du texte inséré, ou un formulaire en ligne.'],
  'skills|Index source': ['Source de l’index', 'Par défaut, c’est le relais Kybernos : une copie en lecture seule de l’index skills.sh, rafraîchie environ toutes les heures.'],
  'skills|Writable folders': ['Dossiers modifiables', 'La création et l’installation de skills s’écrivent uniquement dans ces dossiers.'],
  'tools|Profile': ['Profil', 'Active des capacités expérimentales et branche des outils externes sur un profil Kybernos.'],
  'connectors|Composio key': ['Clé Composio', 'Ta clé personnelle Composio : elle pilote cet onglet ET les agents du chat.'],
  'connectors|Kybernos Cloud': ['Kybernos Cloud', 'Les connexions sont gérées par ton compte Kybernos : pas de clé à gérer, et tes comptes te suivent d’un appareil à l’autre.'],
  'web search|Default engine': ['Moteur par défaut', 'Les agents l’essaient en premier.', 'Par défaut'],
  'web search|Sites': ['Sites', 'Un par ligne ou séparés par des virgules. « exemple.com » ne garde que ce site.'],
  'voice|Composer microphone': ['Micro du composer', 'La dictée de ce plugin prend la place du micro natif, juste avant Envoyer.'],
  'voice|Read replies aloud as they arrive': ['Lire les réponses à voix haute à leur arrivée', ''],
  'voice|Voice engines': ['Moteurs de voix', '', 'Apple say'],
  'audio & video calls|Audio & Video Calls': ['Appels audio et vidéo', 'Parler en direct à ton assistant ou à un membre de ton équipe, à voix haute, depuis n’importe quelle session.'],
  'servers|Add a server': ['Ajouter un serveur', ''],
  'remote control|Remote control': ['Contrôle à distance', ''],
  'remote control|Link a phone': ['Relier un téléphone', '', 'Relier un téléphone en trois étapes'],
  'kybernos connect|Messaging apps': ['Messageries', ''],
  'kybernos connect|Kaby’s computer': ['Ordinateur de Kaby', ''],
  'remote control|Sign in another browser': ['Connecter un autre navigateur', 'Sur le même réseau, sans compte : un code QR qui ouvre un lien privé, ou une demande à autoriser.'],
  'learned skills|How much may Kaby do on its own?': ['Que peut faire Kaby tout seul ?', 'Trois niveaux : me demander à chaque fois, améliorer ses propres skills, créer et améliorer.'],
  'learned skills|Confidence threshold': ['Seuil de confiance', 'Kaby n’agit seul que si le score atteint cette ligne.'],
  'learned skills|Audit trail': ['Journal d’audit', 'Chaque création, amélioration, acceptation, refus et annulation, avec le score et ses parties.'],
  'learned skills|Tasks you repeat': ['Tâches que tu répètes', 'Kaby compare le premier message de tes conversations et te prévient quand tu redemandes la même chose.'],
  'learned skills|Weekly card': ['Carte hebdomadaire', 'Une carte sur l’accueil d’une nouvelle conversation, une fois par semaine, quand il s’est passé quelque chose.'],
  'learned skills|Sharing with the team': ['Partage avec l’équipe', 'Signaler une compétence prête à être proposée à ton équipe.'],
  'atlas|Update': ['Mettre à jour', 'L’Atlas ne lit tes fichiers et tes plugins que lorsque tu le demandes.'],
  'kybernos suite|Check for updates': ['Rechercher des mises à jour', ''],
  'about|Check for updates automatically': ['Vérifier les mises à jour automatiquement', ''],
  'about|Version': ['Version', '', 'Moteur'],
  // The themes listing (A7): its French twin, required for every row of the index (test-settings-search.mjs:146).
  'templates|From a catalogue': ['Depuis un catalogue', 'Les modèles sectoriels que publient les catalogues que tu as ajoutés, chacun avec le niveau que le vérificateur a rendu.'],
}
// The tabs and sections of the French pages.
const KB_SS_SEC_FR = { Behaviour: 'Comportement', Essentials: 'Essentiel', 'Glass and background': 'Verre et fond', Colors: 'Couleurs', 'Text and shape': 'Texte et forme', Animation: 'Animation', Icons: 'Icônes', Accessibility: 'Accessibilité' }
const KB_SS_STOP = ['the', 'of', 'my', 'le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'a', 'to', 'in', 'el', 'los']
const kbSsNorm = (s) => {
  try { return String(s === undefined || s === null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() } catch (e) { return String(s || '').toLowerCase().trim() }
}
const kbSsToks = (s) => kbSsNorm(s).split(' ').filter((t) => t !== '')
// The translation pack other languages are served from (the Language page translates the French of every pack bundles publish in
// window.__KB_I18N_PACKS__; the result is read back under « settingsidx.<key> »): a stable key per row, from its page and its label.
const KB_SS_PACK = 'settingsidx'
const kbSsSlug = (page, label) => kbSsNorm(page + ' ' + label).replace(/ /g, '-')
/** The strings of a row in a language: { sec, label, desc, at }. French from KB_SS_FR, any other translated language from its pack, else English. */
const kbSsLocalise = (r, lang, pack) => {
  const en = { sec: r[1], label: r[2], desc: r[3], at: r[7] || r[2] }
  const base = String(lang === undefined || lang === null ? 'en' : lang).split(/[-_]/)[0]
  if (base === 'kybernos' || base === 'fr') {
    const f = KB_SS_FR[r[0] + '|' + r[2]]
    return { sec: KB_SS_SEC_FR[r[1]] === undefined ? r[1] : KB_SS_SEC_FR[r[1]], label: f === undefined ? en.label : f[0], desc: f === undefined ? en.desc : f[1], at: f === undefined ? en.at : (f[2] || f[0]) }
  }
  if (base === 'en' || pack === undefined || pack === null) return en
  const slug = kbSsSlug(r[0], r[2])
  const get = (k, d) => { const v = pack[KB_SS_PACK + '.' + slug + '.' + k]; return typeof v === 'string' && v !== '' ? v : d }
  const sv = pack[KB_SS_PACK + '.sec.' + kbSsSlug('', r[1])]
  const label = get('l', en.label)
  return { sec: r[1] === '' || typeof sv !== 'string' || sv === '' ? r[1] : sv, label, desc: get('d', en.desc), at: get('a', label === en.label ? en.at : label) }
}
/** What this index adds to the translation corpus: { key: { fr, en } } for every label, description, text to go to and section. */
const kbSsPackKeys = (rows) => {
  const keys = {}
  for (const r of rows) {
    const f = KB_SS_FR[r[0] + '|' + r[2]]
    const slug = kbSsSlug(r[0], r[2])
    keys[slug + '.l'] = { fr: f === undefined ? r[2] : f[0], en: r[2] }
    const frDesc = f === undefined ? r[3] : f[1]
    if (r[3] !== '' && frDesc !== '') keys[slug + '.d'] = { fr: frDesc, en: r[3] }
    if (r[7]) keys[slug + '.a'] = { fr: f !== undefined && f[2] ? f[2] : r[7], en: r[7] }
    if (r[1] !== '') keys['sec.' + kbSsSlug('', r[1])] = { fr: KB_SS_SEC_FR[r[1]] === undefined ? r[1] : KB_SS_SEC_FR[r[1]], en: r[1] }
  }
  return keys
}
// Edit distance with swapped neighbours counted as one edit (« theem » for « theme »).
const kbSsLev = (a, b, max) => {
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > max) return max + 1
  const d = []
  for (let i = 0; i <= m; i += 1) d[i] = [i]
  for (let j = 0; j <= n; j += 1) d[0][j] = j
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[m][n]
}
// A typo is forgiven in words of five letters or more that start alike: one edit, two from eight letters. Short words never (« font » is not « fond »).
const kbSsNear = (q, words) => {
  if (q.length < 5) return null
  const max = q.length >= 8 ? 2 : 1
  for (const w of words) if (w.length >= 4 && w[0] === q[0] && kbSsLev(q, w, max) <= max) return w
  return null
}
/** The index, ready to search in a language: every row with its words cut once. What the page draws in that language is what is shown and what
 *  the label words are cut from; the English label, description and section stay searchable too (a French reader may type « font size »). */
const kbSsBuild = (rows, lang, pack) => rows.map((r, i) => {
  const L = kbSsLocalise(r, lang, pack)
  return {
    i, page: r[0], sec: L.sec, label: L.label, desc: L.desc, opts: r[4], kw: r[5], dup: r[6] || null, at: L.at, key: r[0] + '|' + r[2],
    lt: kbSsToks(L.label), kt: kbSsToks(r[5] + (L.label === r[2] ? '' : ' ' + r[2])), dt: kbSsToks(L.desc + (L.desc === r[3] ? '' : ' ' + r[3])), ot: kbSsToks(r[4]),
    st: kbSsToks(L.sec + (L.sec === r[1] ? '' : ' ' + r[1]))
  }
})
// One word of the query against one row: the best field it hits, its score, and the word that did.
const kbSsWord = (q, e, pageToks) => {
  let best = { s: 0, f: '', w: '' }
  const put = (s, f, w) => { if (s > best.s) best = { s, f, w } }
  for (const t of e.lt) { if (t === q) put(12, 'label', t); else if (q.length >= 2 && t.startsWith(q)) put(10, 'label', t); else if (q.length >= 3 && t.includes(q)) put(6, 'label', t) }
  for (const t of e.kt) { if (t === q) put(8, 'kw', t); else if (q.length >= 3 && t.startsWith(q)) put(7, 'kw', t) }
  for (const t of e.ot) { if (t === q) put(9, 'value', t); else if (q.length >= 3 && t.startsWith(q)) put(6, 'value', t) }
  for (const t of e.dt) { if (t === q) put(3, 'desc', t); else if (q.length >= 3 && t.startsWith(q)) put(2, 'desc', t) }
  for (const t of e.st.concat(pageToks)) { if (t === q || (q.length >= 3 && t.startsWith(q))) put(2, 'page', t) }
  if (best.s < 6) {
    const a = kbSsNear(q, e.lt)
    if (a !== null) put(6, 'typo', a)
    else { const b = kbSsNear(q, e.kt); if (b !== null) put(5, 'typo', b) }
  }
  return best
}
/**
 * Search the Settings.   entries: kbSsBuild(KB_SS_INDEX)   titles: { pageKey: title as drawn in the menu now } (one per page that exists)
 * Returns { list, total }: list is what to show, in order — { kind: 'page', key, rel, typo } for a page found by its title (or typo of it),
 * { kind: 'item', e, also, why } for a setting (also: the same setting shown on other pages, why: what matched besides the label), and the pages
 * found only by a related word last. A setting that two pages both show (the mode, the text size) is one result.
 */
const kbSsSearch = (query, entries, titles) => {
  const qs = kbSsToks(query).filter((t) => KB_SS_STOP.indexOf(t) === -1)
  if (qs.length === 0) return { list: [], total: 0 }
  const full = kbSsNorm(query)
  const pageToks = (key) => kbSsToks(titles[key] || '')
  const hits = []
  for (const e of entries) {
    if (titles[e.page] === undefined) continue // the page is not in this menu (a module switched off): its rows are not either
    let total = 0
    const why = []
    for (const q of qs) {
      const w = kbSsWord(q, e, pageToks(e.page))
      if (w.s === 0) { total = 0; break }
      total += w.s
      if (w.f === 'kw' || w.f === 'value' || w.f === 'typo') why.push({ q, f: w.f, w: w.w })
    }
    if (total === 0) continue
    if (kbSsNorm(e.label).indexOf(full) !== -1) total += 8
    hits.push({ e, s: total, why })
  }
  const canon = (e) => (e.dup === 'mode' ? e.page === 'theme' : e.dup === 'fs' ? e.page === 'general' : true)
  hits.sort((a, b) => b.s - a.s || (canon(b.e) ? 1 : 0) - (canon(a.e) ? 1 : 0) || a.e.i - b.e.i)
  const seen = new Map()
  const items = []
  for (const h of hits) {
    h.also = []
    if (h.e.dup !== null) {
      if (seen.has(h.e.dup)) { seen.get(h.e.dup).also.push(h.e); continue }
      seen.set(h.e.dup, h)
    }
    items.push(h)
  }
  const pages = []
  for (const key of Object.keys(titles)) {
    const tt = pageToks(key)
    const kk = kbSsToks(KB_SS_PAGE_KW[key] || '')
    let ok = true
    let typo = null
    let rel = null
    for (const q of qs) {
      if (tt.some((t) => t === q || (q.length >= 2 && t.startsWith(q)))) continue
      if (q.length >= 3 && kk.some((t) => t === q || t.startsWith(q))) { rel = q; continue }
      const n = kbSsNear(q, tt)
      if (n !== null) { typo = { q, w: n }; continue }
      ok = false
      break
    }
    if (ok) pages.push({ kind: 'page', key, typo, rel })
  }
  const list = pages.filter((p) => p.rel === null).slice(0, 3)
    .concat(items.slice(0, 8).map((h) => ({ kind: 'item', e: h.e, also: h.also, why: h.why })))
    .concat(pages.filter((p) => p.rel !== null).slice(0, 2))
  return { list, total: list.length }
}
// </kb-settings-search>

// ── DSH's Settings, opened from outside the sidebar (<kb-open-settings>) ─────────────────────────────────────
// The sidebar's settings seat renders DSH's ACCOUNT launcher (slot `settings.launcher`) whenever the account plugin is mounted, and
// the trigger of that launcher opens an account popover (Settings / Feedback / Sign in), not the Settings dialog. Everything that
// clicked « the trigger of the settings area » to reach Settings therefore opened that popover instead (seen on DSH 0.2.1-alpha.4).
// The opener of the dialog is the launcher's own `openSettings` prop (contract: SettingsLauncherOwnerProps): read it from React and
// call it. Fallbacks, in order: the dialog trigger the shell renders when NO launcher is registered, then the launcher's own popover
// (its first entry is Settings; it is kept invisible while that entry is picked). Nothing depends on a hashed class name: slot
// names and ARIA are DSH's contract; React's fiber fields have been stable for years and the ladder survives their loss.
let kbOpeningSettings = false
const kbReactSettingsOpener = () => {
  try {
    const launcher = document.querySelector('[data-slot="settings.launcher"]')
    if (launcher === null) return null
    const nodes = [launcher].concat(Array.prototype.slice.call(launcher.querySelectorAll('*'), 0, 6))
    for (const node of nodes) {
      const key = Object.keys(node).find((x) => x.indexOf('__reactFiber$') === 0)
      let fiber = key === undefined ? null : node[key]
      for (let depth = 0; fiber !== null && fiber !== undefined && depth < 30; depth += 1, fiber = fiber.return) {
        const p = fiber.memoizedProps
        if (p === null || p === undefined || typeof p !== 'object') continue
        // The launcher component itself, then (further up) the settings root that handed it the prop.
        if (typeof p.openSettings === 'function') return p.openSettings
        if (p.actions !== null && typeof p.actions === 'object' && typeof p.actions.open === 'function' && typeof p.renderSlot === 'function') return p.actions.open
      }
    }
  } catch (e) { /* React internals moved: the fallbacks are next */ }
  return null
}
/** Opens DSH's Settings dialog. `true` when something was triggered (the popover route finishes a moment later). */
const kbOpenDshSettings = () => {
  const opener = kbReactSettingsOpener()
  if (opener !== null) {
    try { opener(); return true } catch (e) { /* fall through */ }
  }
  try {
    // An engine older than the account launcher draws the plain trigger: found by ARIA, then by its (hashed) class as before.
    const dialogTrigger = document.querySelector('[data-slot="sidebar.settings"] button[aria-haspopup="dialog"]')
    if (dialogTrigger !== null) { dialogTrigger.click(); return true }
    const legacy = document.querySelector('[class*="settingsArea"] button[class*="trigger"]')
    if (legacy !== null && legacy.getAttribute('aria-haspopup') !== 'menu' && legacy.closest('[data-slot="settings.launcher"]') === null) { legacy.click(); return true }
  } catch (e) { /* fall through */ }
  try {
    const trigger = document.querySelector('[data-slot="settings.launcher"] button')
    if (trigger === null) return false
    const veil = document.createElement('style')
    veil.textContent = '[role="menu"]{visibility:hidden !important}'
    document.head.appendChild(veil)
    kbOpeningSettings = true
    try { trigger.click() } finally { kbOpeningSettings = false }
    let tries = 0
    const pick = () => {
      tries += 1
      const item = document.querySelector('[role="menu"] [role="menuitem"]')
      if (item !== null) {
        try { item.click() } catch (e) { /* popover gone */ }
        veil.remove()
        return
      }
      if (tries < 20) { window.setTimeout(pick, 25); return }
      // No entry showed up: close the popover again and give up quietly.
      veil.remove()
      if (trigger.getAttribute('aria-expanded') === 'true') {
        kbOpeningSettings = true
        try { trigger.click() } finally { kbOpeningSettings = false }
      }
    }
    window.setTimeout(pick, 0)
    return true
  } catch (e) { return false }
}
/**
 * A click on DSH's account launcher never reaches its popover while the Kybernos footer is there:
 *  - a script's click (`isTrusted` false) is a plugin reaching for Settings through the old trigger: it gets Settings;
 *  - a real click (the shell's class names moved and the launcher showed up) lands in the footer's own menu.
 * Without a Kybernos footer a real click is left to DSH. Capture phase on the document: it runs before React's root listener.
 */
const kbInstallLauncherGuard = () => {
  const onClick = (ev) => {
    if (kbOpeningSettings === true) return
    const target = ev.target
    if (target === null || target === undefined || typeof target.closest !== 'function') return
    if (target.closest('[data-slot="settings.launcher"]') === null) return
    if (ev.isTrusted !== true) {
      ev.preventDefault()
      ev.stopImmediatePropagation()
      kbOpenDshSettings()
      return
    }
    if (document.querySelector('[data-kb="foot-signin"], [data-kb="workspace-card"]') === null) return
    ev.preventDefault()
    ev.stopImmediatePropagation()
    try { window.dispatchEvent(new Event('kybernos-cloud:menu')) } catch (e) { /* no Event */ }
  }
  document.addEventListener('click', onClick, true)
  try { window.__kbOpenDshSettings = kbOpenDshSettings } catch (e) { /* no window */ }
  return () => {
    document.removeEventListener('click', onClick, true)
    try { if (window.__kbOpenDshSettings === kbOpenDshSettings) delete window.__kbOpenDshSettings } catch (e) { /* no window */ }
  }
}
// </kb-open-settings>

/**
 * Opens DSH's Settings on a page, by the id of its section (« kybernos-models »): the dialog first, then the cell of that page, read from the cell's React
 * key (the same in every language), with the English title as the fallback when the shell's internals moved. `names` are tried in order. The wizard's
 * « Change » links and the « no model » card of the chat share it.
 */
const kbOpenSettingsPage = (names) => {
  try {
    if (kbOpenDshSettings() !== true) return
    const norm = (s) => String(s === undefined || s === null ? '' : s).toLowerCase().normalize('NFD').replace(new RegExp('[' + String.fromCharCode(0x300) + '-' + String.fromCharCode(0x36f) + ']', 'g'), '').replace(/\s+/g, ' ').trim()
    let tries = 0
    const tick = () => {
      tries += 1
      const cells = Array.prototype.slice.call(document.querySelectorAll('nav button'))
      for (const name of names) {
        let hit = cells.find((c) => { try { return kbNavKeyOf(c) === name } catch (e) { return false } })
        if (hit === undefined && typeof KB_NAV_KEYS === 'object' && typeof KB_NAV_KEYS[name] === 'string') hit = cells.find((c) => norm(c.textContent) === KB_NAV_KEYS[name])
        if (hit !== undefined) { hit.click(); return }
      }
      if (tries < 25) window.setTimeout(tick, 120)
    }
    window.setTimeout(tick, 150)
  } catch (e) { /* the shell moved: the person opens Settings by hand */ }
}
// The other bundles that point at a Settings page (kybernos-kyber's « Open Remote control » / « Kybernos Connect ») use this seam; without it their line stays plain text.
if (typeof window !== 'undefined') window.__KB_SETTINGS_PAGE__ = kbOpenSettingsPage

// ── Phrase table (French source → English) ─────────────────────────────────
// The inner views (Projects, the kyber editor, the quiz/cards/summary/sheet players, the Composio panel, dictation) say their sentences through
// `kbe` instead of one `KB_T` key per sentence. This table is the French twin of those sentences: the KEY is the French
// phrase (it is also the key under which a translated language stores its version and the source text the Language plugin translates from), the
// VALUE is the English text the code holds. A phrase the table does not know is shown in English. Entries marked « demo data » are fixture strings,
// not interface labels: they translate to themselves.
const KB_FR_EN = {
  // ── Publish button of the Creations (KbPublishDialog) ──
  "Publier": "Publish",
  "En ligne": "Online",
  "Publier cette page": "Publish this page",
  "Page en ligne": "Online page",
  "Mettre en ligne": "Put online",
  "Vérification de la page…": "Checking the page…",
  "Mise en ligne…": "Putting it online…",
  "Retrait en cours…": "Taking it down…",
  "L’adresse de la page": "The address of the page",
  "Choisis un nom pour l’adresse.": "Choose a name for the address.",
  "Un nom compte de 3 à 32 lettres, chiffres ou tirets, sans tiret au début ni à la fin.": "A name is 3 to 32 letters, digits or hyphens, with no hyphen at the start or the end.",
  "Ce nom est réservé : choisis-en un autre.": "That name is reserved: choose another.",
  "Ce nom a été retiré par Kybernos et ne peut plus servir : choisis-en un autre.": "That name was taken down by Kybernos and cannot be used again: choose another.",
  "Ce nom est déjà pris par quelqu’un d’autre : choisis-en un autre.": "That name is already used by someone else: choose another.",
  "Tu as déjà une page avec ce nom : la mettre en ligne remplace l’ancienne.": "You already have a page with this name: putting this one online replaces it.",
  "La page et les fichiers qu’elle utilise": "The page and the files it uses",
  "Non envoyés": "Not sent",
  "Une page n’utilise que les fichiers de son dossier, de types web courants.": "A page only uses files of its own folder, of the usual web kinds.",
  "Public : toute personne qui a l’adresse peut l’ouvrir. Ne publie pas d’informations privées.": "Public: anyone who has the address can open it. Do not publish private information.",
  "Pages en ligne": "Pages online",
  "Tu n’es pas connecté à Kybernos. Les pages sont mises en ligne depuis ton compte.": "You are not signed in to Kybernos. Pages are put online from your account.",
  "Se connecter à Kybernos": "Sign in to Kybernos",
  "La page est en ligne.": "The page is online.",
  "La page est mise à jour.": "The page is updated.",
  "Adresse copiée": "Address copied",
  "Ouvrir la page": "Open the page",
  "Mettre à jour": "Update",
  "Retirer…": "Take down…",
  "Dernier envoi": "Last sent",
  "La page est une copie. Après avoir modifié le fichier, appuie sur Mettre à jour pour envoyer la nouvelle version.": "The page is a copy. After you edit the file, press Update to send the new version.",
  "Retirer cette page ?": "Take down this page?",
  "L’adresse ne fonctionne plus tout de suite. Ton fichier reste où il est.": "The address stops working right away. Your file stays where it is.",
  "Retirer la page": "Take down",
  "Laisser en ligne": "Keep it online",
  "La page est retirée. Son adresse ne fonctionne plus.": "The page is taken down. Its address no longer works.",
  "Retirée par Kybernos": "Taken down by Kybernos",
  "Cette page ne respectait pas les conditions d’utilisation. Si tu penses que c’est une erreur, écris à Kybernos en donnant l’adresse ci-dessus.": "This page broke the terms of use. If you think this is a mistake, contact Kybernos and give the address above.",
  "Choisir un autre nom": "Choose another name",
  "Tu as atteint la limite de pages en ligne": "You have reached the limit of pages online",
  "Retires-en une pour mettre celle-ci en ligne.": "Take one down to put this one online.",
  "Cette page est trop lourde pour le serveur : une page pèse 4 Mo au plus.": "This page is too big for the server: a page can be 4 MB at most.",
  "Cette page pèse": "This page is",
  "Une page pèse 4 Mo au plus.": "A page can be 4 MB at most.",
  "Les fichiers les plus lourds": "The largest files",
  "Allège-les ou retire-les, puis réessaie.": "Make these smaller or remove them, then try again.",
  "Seule une page HTML de tes Créations peut être mise en ligne.": "Only an HTML page of your Creations can be put online.",
  "Ce fichier n’existe plus.": "That file does not exist any more.",
  "Le serveur a refusé certains fichiers.": "The server refused some of the files.",
  "Trop de mises en ligne en une minute : attends un instant, puis réessaie.": "Too many publications in a minute: wait a moment, then try again.",
  "L’hébergement n’a pas répondu. Rien n’a changé : réessaie dans une minute.": "The hosting did not answer. Nothing was changed: try again in a minute.",
  "Ce nom est en cours de nettoyage, ou la page a changé pendant la mise en ligne : réessaie dans une minute.": "That name is being cleaned up, or the page changed while it was put online: try again in a minute.",
  "Le serveur met d’autres pages en ligne : réessaie dans un instant.": "The server is busy putting other pages online: try again in a moment.",
  "La page est encore en cours de mise en ligne. Appuie de nouveau dans quelques secondes : c’est la même page, pas une deuxième.": "The page is still being put online. Press the button again in a few seconds: it is the same page, not a second one.",
  "Kybernos n’a pas répondu. Rien n’a changé : réessaie dans une minute.": "Kybernos did not answer. Nothing was changed: try again in a minute.",
  "La mise en ligne de pages n’est pas encore disponible sur ce serveur.": "Putting a page online is not available on this server yet.",
  "La page n’a pas pu être mise en ligne.": "The page could not be put online.",
  "Publier…": "Publish…",
  "Ouvrir la page en ligne": "Open online page",
  "Mettre à jour la page en ligne": "Update online page",
  "Retirer la page en ligne…": "Take down online page…",
  "Mise à jour de la page en ligne…": "Updating the online page…",
  "Page en ligne mise à jour": "Online page updated",
  "Cette page est en ligne : voir ses options": "This page is online: see its options",
  "Mettre cette page en ligne sur internet": "Put this page online on the internet",
  'aperçu tronqué': 'preview truncated',
  'Session + Lead': 'Session + Lead',
  // ── Onglet « Outils » (02/10) : entrées manquantes de l'en-tête, des filtres et du tableau ──
  'Actif': 'Active',
  'À installer': 'To install',
  'Capacité expérimentale': 'Experimental capability',
  'Outil externe': 'External tool',
  'Retirer': 'Remove',
  'Installation…': 'Installing…',
  'Config': 'Config',
  'Copier le chemin du fichier de config': 'Copy the config file path',
  'Profil': 'Profile',
  'détecté': 'detected',
  'Actifs': 'Active',
  'outils exposés au modèle': 'tools exposed to the model',
  'Appliquer le preset recommandé': 'Apply the recommended preset',
  'Filtrer par type': 'Filter by type',
  'Tout': 'All',
  'Affichage': 'View',
  'Type': 'Type',
  'Statut': 'Status',
  'Part des outils': 'Share of tools',
  'Action': 'Action',
  'Total affiché': 'Total shown',
  'pèse': 'weighs',
  'du contexte outils': 'of the tools context',
  // ── Onglet « Outils » (22/09/2026) ────────────────────────────────────────
  // Les phrases de l'onglet vivent en français dans la source : la table
  // ci-dessous porte leur anglais. Les fiches d'outil arrivent de l'hôte
  // (pourquoi / ce que ça demande) : leurs clés doivent correspondre AU
  // CARACTÈRE PRÈS, sinon `kbf` rend le français sous locale `en`.
  'Aperçu': 'Dry run',
  'Aperçu à blanc — rien n’a été écrit.': 'Dry run — nothing was written.',
  'Aucun outil monté dans ce profil pour l’instant.': 'No tool is mounted in this profile yet.',
  'Capacité du moteur (le modèle courant relit son travail) : aucun paquet à monter depuis ce plugin.': 'An engine capability (the current model reviews its own work): no package to mount from this plugin.',
  'Capacités expérimentales': 'Experimental capabilities',
  'Cua Driver natif': 'Cua native driver',
  'Ce que ça change dans la session': 'What it changes in the session',
  'Commande copiée.': 'Command copied.',
  'Connexion officielle : sous-agent Claude Code via le SDK natif. Exige une authentification CLI — l’app Desktop ne suffit pas.': 'Official connection: Claude Code subagent through the native SDK. Requires a CLI login — the desktop app is not enough.',
  'Connexion officielle : sous-agent Codex par le protocole app-server.': 'Official connection: Codex subagent through the app-server protocol.',
  'Copier la commande': 'Copy the command',
  'Déjà monté dans ce profil — rien à faire.': 'Already mounted in this profile — nothing to do.',
  'Demande : ': 'Requires: ',
  'Enregistrement de l’écran + Accessibilité (Réglages système > Confidentialité).': 'Screen Recording + Accessibility (System Settings > Privacy).',
  'Installé, non monté': 'Installed, not mounted',
  'Installer & configurer': 'Install & configure',
  'Le paquet est absent de ce profil : écrire le patch sans le paquet casserait le démarrage.': 'The package is missing from this profile: writing the patch without it would break startup.',
  'Lecture de l’état réel…': 'Reading the real state…',
  'Monté': 'Mounted',
  'Non installé': 'Not installed',
  'Non supporté': 'Not supported',
  'Outils externes': 'External tools',
  'Pas de paquet connu': 'No known package',
  'Pilote': 'Driver',
  'Pilote actif': 'Active driver',
  'Plugin communautaire : aucun paquet vérifié de notre côté, donc aucune installation proposée ici.': 'Community plugin: no package verified on our side, so no installation is offered here.',
  'Preset recommandé': 'Recommended preset',
  'Profil détecté': 'Detected profile',
  'Profil lu : ': 'Profile read: ',
  'Registre à place unique': 'Single-slot registry',
  'Retirer (restaurer la sauvegarde)': 'Remove (restore the backup)',
  'Retrait…': 'Removing…',
  'Rien côté système — le navigateur est lancé par le pilote, dans un profil temporaire.': 'Nothing at the system level — the browser is launched by the driver, in a temporary profile.',
  'outils': 'tools',
  'outils exposés': 'tools exposed',
  'paquet absent': 'package missing',
  'à la demande': 'on request',
  'par DSH_PROFILE': 'from DSH_PROFILE',
  'Cette session': 'This session',
  'à la ligne de commande': 'from the command line',
  'au défaut du profil': 'from the profile default',
  'par repli': 'as a fallback',
  'écriture refusée': 'write refused',
  ' (dernier état connu)': ' (last known state)',
  ' en échec · ': ' failed · ',
  ' modèles sondés OK · ': ' probed models OK · ',
  ' non sondés · ': ' not probed · ',
  ' outil connecté': ' connected tool',
  ' outils connectés': ' connected tools',
  ' (tout le compte, pas seulement ce que ce projet déclare)': ' (whole account, not only what this project declares)',
  ' (tout le compte, pas seulement ce que cette équipe réclame)': ' (whole account, not only what this team claims)',
  'Aucune connexion Composio réelle trouvée sur ce compte.': 'No real Composio connection found on this account.',
  'Lecture des outils réclamés…': 'Reading the claimed tools…',
  ' retournée': ' returned',
  ' Régénère cet artifact avec des paramètres différents.': ' Regenerate this artifact with different settings.',
  ' répondu': ' answered',
  ' répondues': ' answered',
  ' juste': ' correct',
  ' justes': ' correct',
  ' s) : le modèle a besoin d au moins une demi-seconde.': ' s): the model needs at least half a second.',
  ' sur le budget déclaré': ' of the declared budget',
  ' Vérifier': ' Check',
  ' · déclaré, non connecté': ' · declared, not connected',
  '\n\n— Rendu générique : ajoute artifact_miniapp.renderer dans la skill pour un rendu dédié.': '\n\n— Generic render: add artifact_miniapp.renderer in the skill for a dedicated render.',
  'Accès micro refusé — autorise le micro pour cette page': 'Microphone access denied — allow the mic for this page',
  'Afficher le détail': 'Show the detail',
  'Afficher les points': 'Show the points',
  'Aucune section budget dans les fichiers d’équipe du projet.': 'No budget section in the project’s team files.',
  'Aucun budget déclaré pour y rapporter cette dépense.': 'No declared budget to report this spend against.',
  'Aucune équipe d’agents IA n’a encore tourné dans les threads de ce projet.': 'No AI agent team has run in this project’s threads yet.',
  'La liste ci-dessous est le catalogue de compétences de l’environnement.': 'The list below is the environment’s skill catalog.',
  'Aucune compétence détectée dans l’environnement — installe une équipe d’agents IA qui en déclare, ou importe-en une depuis le dépôt.': 'No skill detected in the environment — install an AI agent team that declares one, or import one from the repository.',
  'Détacher ': 'Detach ',
  'Rattacher ': 'Attach ',
  'Chercher une compétence…': 'Search for a skill…',
  'Lecture de l’équipe…': 'Reading the team…',
  'Objectif': 'Objective',
  'Tour': 'Round',
  'Instructions envoyées à l’agent': 'Instructions sent to the agent',
  'Épingler': 'Pin',
  'Détacher': 'Unpin',
  'Désépingler la conversation': 'Unpin session',
  'En cours': 'Running',
  'En attente d’approbation': 'Waiting for approval',
  'Plan à relire': 'Plan awaiting review',
  'En attente de réponse': 'Waiting for answer',
  'Conversation terminée': 'Completed',
  'Sous-agents en cours': 'Subagents running',
  'Renommer': 'Rename',
  'Bifurquer la conversation': 'Fork session',
  'Archiver la conversation': 'Archive session',
  'Actions de la conversation': 'Session actions',
  'Cette conversation est en cours. L’arrêter et l’archiver ?': 'This session is still running. Stop it and archive it?',
  'Épinglés': 'Pinned',
  'Replier les épinglés': 'Collapse Pinned',
  'Déplier les épinglés': 'Expand Pinned',
  'Aucune épingle — épingle une conversation depuis son menu « … ».': 'No pins yet — pin a chat from its “…” menu.',
  'erreur inconnue': 'unknown error',
  'Aucun micro détecté': 'No microphone detected',
  'Aucun micro ne correspond à ce périphérique': 'No microphone matches this device',
  'Aucun outil déclaré ni connexion réelle pour ce projet.': 'No declared tool and no real connection for this project.',
  'Aucun son capté pendant ': 'No sound captured for ',
  'Aucune clé Composio configurée sur cette machine : aucune connexion réelle ne peut être listée.': 'No Composio key configured on this machine: no real connection can be listed.',
  'Aucune session': 'No session',
  'Aucune session courante — ouvre une conversation puis reviens ici.': 'No current session — open a conversation and come back here.',
  'Aucune session ne correspond.': 'No session matches.',
  'Aucune échéance déclarée.': 'No declared deadline.',
  'Bonne réponse : ': 'Correct answer: ',
  'Budget déclaré par les équipes d’agents IA du projet': 'Budget declared by the project AI agent teams',
  'Budget forecast 2026.xlsx': 'Budget forecast 2026.xlsx', // donnée de démo, pas un libellé
  'Budgets you can trust': 'Budgets you can trust', // donnée de démo, pas un libellé
  'Ce que l’équipe d’agents IA doit faire à chaque déclenchement…': 'What the AI Agent Team must do on every trigger…',
  'Cet item ne déclare pas de bonne réponse — artefact à corriger.': 'This item declares no correct answer — artifact to fix.',
  'Composants chargés par ce déploiement. Le panneau natif gère l’activation.': 'Components loaded by this deployment. The native panel handles activation.',
  'Composio injoignable : seuls les outils déclarés sont affichés.': 'Composio unreachable: only declared tools are listed.',
  'Composio · aucun compte connecté': 'Composio · no connected account',
  'Connexions réelles Composio — ': 'Real Composio connections — ',
  'Dupliqué': 'Duplicated',
  'Automatisation clonée : ': 'Automation cloned: ',
  'Équipe d’agents IA clonée : ': 'AI Agent Team cloned: ',
  ' — la copie atterrit dans la racine workspace (limite de l’hôte).': ' — the copy lands in the workspace root (host limitation).',
  ' — la copie est dans ton propre dossier.': ' — the copy is in your own folder.',
  'Clonage…': 'Cloning…',
  'Clonage refusé : ': 'Clone refused: ',
  'Export lancé': 'Export started',
  'Export impossible': 'Export failed',
  'Démarrage de session indisponible': 'Session start unavailable',
  'Dépose tes cours : la crew en tire des quiz, des flashcards et des résumés que tu rejoues jusqu’à ce que ce soit su.': 'Drop your courses: the crew turns them into quizzes, flashcards and summaries you replay until you know them.',
  'Détail par équipe d’agents IA': 'Detail by AI agent team',
  'Enregistrement vide': 'Empty recording',
  'Enregistrement…': 'Saving…',
  'Enregistrer': 'Save',
  'Entrée audio': 'Audio input',
  'Fermer': 'Close',
  'Fermer (Échap)': 'Close (Esc)',
  'Retrouver le chat et la section qui ont livré ce fichier': 'Find the chat and section that delivered this file',
  'Retrouver l’origine': 'Find origin',
  'Modifier ce fichier': 'Edit this file',
  'Modifier': 'Edit',
  'Tu as des changements non enregistrés dans ce document. Quitter sans enregistrer ?': 'You have unsaved changes in this document. Leave without saving?',
  'aucun éditeur n’a pu l’ouvrir': 'no editor could open it',
  'Recherche dans les chats…': 'Searching chats…',
  'Livré par': 'Delivered by',
  'Dernier chat à en parler': 'Last chat to mention it',
  'Section': 'Section',
  'Aucun chat ne mentionne ce fichier': 'No chat mentions this file',
  'Recherche impossible': 'Search unavailable',
  'Fichier non trouvé': 'File not found',
  'Fichier trop volumineux pour l’aperçu (max 1,2 Mo)': 'File too large to preview (max 1.2 MB)',
  'Équipes d’agents IA · budget & équipe': 'AI Agent Teams · budget & crew',
  'Le navigateur a suspendu l audio : reclique le micro (un clic sur la page suffit à l autoriser)': 'The browser suspended audio: click the mic again (a click on the page is enough to allow it)',
  'Lecture de l’inventaire…': 'Reading the inventory…',
  'Lecture des connexions Composio…': 'Reading the Composio connections…',
  'Lecture des fichiers d’équipe…': 'Reading the team files…',
  'Les équipes d’agents IA de ce projet ne déclarent aucun outil (connector).': 'This project’s AI agent teams declare no tool (connector).',
  'Lien copié (Hosted only)': 'Link copied (Hosted only)',
  'Micro ': 'Mic ',
  'Micro déjà utilisé par une autre application': 'Microphone already used by another application',
  'Mode révision': 'Review mode',
  'Modifier les paramètres': 'Change the settings',
  'Modifier les paramètres et régénérer': 'Change the settings and regenerate',
  'modèle': 'model',
  'Média illisible : aucun item dans ': 'Unreadable media: no item in ',
  'Non connecté': 'Not connected',
  'Note vocale rangée dans le workspace : ': 'Voice note filed in the workspace: ',
  'Nouvelle session introuvable : équipe non liée': 'New session not found: team not linked',
  'Objectifs': 'Goals',
  'Outils': 'Tools',
  'Ouvrir dans un popup — la page reste derrière': 'Open in a popup — the page stays behind',
  'Ouvrir dans un popup, sans quitter la page': 'Open in a popup without leaving the page',
  'Ouvrir la sidebar': 'Open the sidebar',
  'Ouvrir le gestionnaire de plugins': 'Open the plugin manager',
  'Bundles Kybernos du profil — activer, désactiver et paramétrer sans quitter les Réglages.': 'Kybernos bundles of the profile — enable, disable and configure without leaving Settings.',
  'Lecture des bundles…': 'Reading bundles…',
  'Gestionnaire indisponible sur cet hôte — la liste reste en lecture seule.': 'Manager unavailable on this host — the list stays read-only.',
  'Lecture des bundles impossible.': 'Could not read bundles.',
  'Bascule impossible (bundle protégé ou manager absent).': 'Cannot toggle (protected bundle or no manager).',
  'Composio n’est pas chargé (relance Kybernos une fois) : seuls les outils déclarés sont affichés.': 'Composio is not loaded (restart Kybernos once): only declared tools are listed.',
  'Renommé': 'Renamed',
  'Réponds à toutes les questions avant de corriger': 'Answer every question before grading',
  'réponse inattendue du serveur': 'unexpected server response',
  'Résumé': 'Summary',
  'Résumé illisible : aucune section exploitable dans ': 'Unreadable summary: no usable section in ',
  'Sans clé': 'No key',
  'Goal atteint': 'Goal achieved',
  'Scène ': 'Scene ',
  'Skills, connectors and documents are workspace-level — attach them per project instead of rebuilding them per bot.': 'Skills, connectors and documents are workspace-level — attach them per project instead of rebuilding them per bot.', // donnée de démo, pas un libellé
  'Suiv. →': 'Next →',
  'Supprimé': 'Deleted',
  'tokens sur cette tâche': 'tokens for this task',
  'Tout révéler': 'Reveal all',
  'Transcription refusée (HTTP ': 'Transcription refused (HTTP ',
  'Tâche planifiée enregistrée.': 'Scheduled task saved.',
  'écart de modèle': 'model mismatch',
  'échec de l enregistrement': 'recording failed',
  'Échéance la plus proche : ': 'Closest deadline: ',
  'Épingler en tête': 'Pin to top',
  'équipe': 'team',
  'étape sans identifiant kebab-case : ': 'stage needs a kebab-case id: ',
  ' » : au moins un rôle requis': ' ”: at least one role required',
  ' » : rôle « ': ' ”: role “',
  ' » absent des rôles de l’équipe d’agents IA': '” missing from the AI agent team roles',
  ' » ne peut pas se lire lui-même en entrée': ' ” cannot read itself as input',
  ' » est une réfutation : il faut une étape cible en entrée': ' ” is a refutation: it needs a target stage as input',
  ' » réfute « ': ' ” refutes “',
  ' » mais vient AVANT elle — une réfutation suit toujours sa cible': ' ” but comes BEFORE it — a refutation follows its target',
  ' » : forEach avec ': ' ”: forEach with ',
  ' rôles = ': ' roles = ',
  ' agents PAR élément': ' agents PER item',
  'forme loop : au moins une étape en mode untilConverged (avec maxRounds)': 'loop shape: at least one untilConverged stage (with maxRounds)',
  ' ; reçoit : ': ' ; receives: ',
  ' » reçoit ce que « ': ' ” receives what “',
  ' » a produit et cherche à le détruire — jamais en parallèle de lui': '” produced and tries to break it — never in parallel with it',
  'Tous travaillent en même temps sur le même besoin, sans ordre imposé — on garde ce qui revient.': 'Everyone works on the same need at once, no forced order — whatever recurs, wins.',
  'Chaque étape passe le relais à la suivante : l’ordre est le chemin.': 'Each stage hands over to the next: the order is the path.',
  'Une étape produit, une autre cherche à la détruire ; une dernière tranche entre les deux.': 'One stage produces, another tries to break it; a third slices between the two.',
  'On découpe en unités, un travailleur par unité, puis tout est fusionné.': 'Split into units, one worker per unit, then merge everything.',
  'On recommence jusqu’à ce que le contrôle valide — c’est lui qui décide de s’arrêter, pas le producteur.': 'Repeat until the check passes — the check decides when to stop, not the producer.',
  'un agent PAR élément reçu': 'one agent PER received item',
  'recommencé jusqu’à validation, {max} tours au plus': 'repeated until validated, {max} rounds at most',
  'réponse illisible': 'unreadable reply',
  'réponse illisible (HTTP ': 'unreadable response (HTTP ',
  'Coût': 'Cost',
  'Qualité': 'Quality',
  'Budget': 'Budget',
  'Documents': 'Documents',
  'Synthèse': 'Overview',
  'Projet': 'Project',
  'Livrer la recette bêta P7': 'Ship the P7 beta recipe',
  'Publier les trois archives sous /beta/': 'Publish the three archives under /beta/',
  'Projet · sessions de ce chat': 'Project · sessions of this chat',
  'Le nom de l’espace de travail vient de la page Espaces de travail ; quand il n’y en a pas, l’emplacement reste visible mais vide.': 'The workspace name comes from the Workspaces page; when there is none, the slot stays visible but empty.',
  'Documents du projet : ': 'Project documents: ',
  'Synthèse de l\u2019espace : ': 'Workspace overview: ',
  ' — rien de plus n\u2019est inventé.': ' — nothing else is invented.',
  'les lignes sans tag « ex. » sont des données réelles.': 'the lines without the “ex.” tag are real data.',
  'les lignes sans tag « ex. » viennent de la charge project-data.': 'lines without the “ex.” tag come from the project-data payload.',
  'project-data et runs-index n’ont pas de filtre de période — les blocs montrent l’état courant.': 'project-data and runs-index have no period filter — blocks show the current state.',
  'Aucun budget n’est déclaré pour ce projet : le bloc montre un exemple rempli (tag ex.), jamais un budget inventé. ': 'No budget declared for this project: the block shows a filled example (tag ex.), never an invented budget. ',
  'ligne d’exemple — pas une donnée de production': 'example line — not production data',
  ' affichée': ' shown',
  ' cachée': ' hidden',
  ' : vue par défaut': ': default view',
  ' désarchivée': ' unarchived',
  ' archivée': ' archived',
  'clonée : ': 'cloned: ',
  ' — copie': ' — copy',
  'Vue rétablie': 'View restored',
  'Par défaut': 'Default',
  'Archivée': 'Archived',
  'Désarchiver': 'Unarchive',
  'Archiver': 'Archive',
  'Sessions couvertes': 'Sessions covered',
  'racine + session courante': 'root + current session',
  'jeu d\u2019exemple': 'example set',
  'Avertissements': 'Warnings',
  'Exécutions enregistrées': 'Recorded runs',
  '200 dernières': 'last 200',
  'Sessions avec runs': 'Sessions with runs',
  'une entrée = une session': 'one entry = one session',
  'Vues sélectionnables': 'Selectable views',
  'Vues cachées': 'Hidden views',
  'Vues cachées — choisir celle à remettre': 'Hidden views — pick one to restore',
  'Rétablir': 'Restore',
  'Les deux blocs n\u2019ont pas de filtre de période : ils montrent l\u2019état courant.': 'Neither block has a period filter: both show the current state.',
  'Créer un Dashboard avec l’IA': 'Create a dashboard with AI',
  'Améliorer avec l’IA': 'Improve with AI',
  'Lecture — skill insight-principe': 'Reading — insight-principe skill',
  'clés': 'keys',
  ' appliquée — ': ' applied — ',
  ' blocs affichés.': ' blocks shown.',
  ' cachée.': ' hidden.',
  ' devient la vue par défaut.': ' becomes the default view.',
  ' archivée.': ' archived.',
  ' désarchivée.': ' unarchived.',
  'Copie créée : ': 'Copy created: ',
  ' rétablie.': ' restored.',
  'Nouveau chat ouvert avec le pré-message.': 'New chat opened with the pre-message.',
  'Vue par défaut': 'Default view',
  'sélectionner une carte rafraîchit le dashboard': 'picking a card refreshes the dashboard',
  ' appels LLM sur la période': ' LLM calls over the period',
  ' appel LLM sur la période': ' LLM call over the period',
  ' d’économie sur ': ' saved over ',
  'Impossible de lire les chiffres de qualité. Relance Kybernos une fois, puis rouvre cette page.': 'The quality figures cannot be read. Restart Kybernos once, then open this page again.',
  'réponse invalide du host': 'invalid host response',
  'réponse vide du modèle': 'empty model response',
  'raison inconnue': 'unknown reason',
  'Partager ce projet': 'Share this project',
  'Privé': 'Private',
  'Lien public': 'Public link',
  'Partager cette création': 'Share this creation',
  'Partager cette équipe d’agents IA': 'Share this AI agent team',
  'Création': 'Creation',
  'Visible uniquement par toi': 'Only you can see it',
  'Espace ': 'Space ',
  'Visible par tous les membres de l’espace': 'Visible to every member of the space',
  'Peut voir': 'Can view',
  'Peut modifier': 'Can edit',
  'Espace personnel': 'Personal space',
  'Ton espace n’a qu’un membre : toi — l’accès équipe s’affiche sur un espace partagé': 'Your space has a single member: you — team access shows up on a shared space',
  'Toute personne avec le lien peut voir': 'Anyone with the link can view',
  'Branche Kybernos Cloud pour partager par lien': 'Connect Kybernos Cloud to share by link',
  'Lien public : ': 'Public link: ',
  'Lien copié — ': 'Link copied — ',
  'Enregistrement refusé : ': 'Save refused: ',
  'Lien public créé': 'Public link created',
  'Téléchargement impossible': 'Download failed',
  'hébergement refusé : ': 'hosting refused: ',
  'partage refusé : ': 'sharing refused: ',
  'lien copié — ': 'link copied — ',
  'réseau indisponible': 'network unavailable',
  'Reste sur ce Mac. Rien n’en sort.': 'Stays on this Mac. Nothing leaves it.',
  'Reste sur cet ordinateur. Rien n’en sort.': 'Stays on this computer. Nothing leaves it.',
  'Le texte de la réponse est envoyé à Microsoft pour être synthétisé.': 'The reply text is sent to Microsoft to be synthesized.',
  'Système': 'System',
  'Modèle': 'Model',
  'Fournisseur': 'Provider',
  'Opération': 'Operation',
  'Accès': 'Access',
  'Rôle': 'Role',
  'Canal': 'Channel',
  'Composant': 'Component',
  'Détail': 'Detail',
  'En attente de décision': 'Awaiting decision',
  'Échec': 'Failed',
  'Skill prompt-lab — mode « boucle critique ». Cible : ': 'Skill prompt-lab — “critical loop” mode. Target: ',
  ' (mission : ': ' (mission: ',
  '.\nMène des tours : 1) pose-moi au plus 3 questions de cadrage ; 2) propose une réponse type ; 3) critique-la contre des critères mesurables ; 4) rends la version améliorée. Répète jusqu’à ce qu’un tour n’apporte plus rien, puis livre le prompt final prêt à copier.': '.\nRun rounds: 1) ask me at most 3 framing questions; 2) draft a reference answer; 3) critique it against measurable criteria; 4) return the improved version. Repeat until a round adds nothing, then deliver the final copy-ready prompt.',
  'Skill prompt-lab — mode « défi adversarial ». Cible : ': 'Skill prompt-lab — “adversarial challenge” mode. Target: ',
  '.\nFais travailler 3 modèles en relais : le modèle A écrit une première réponse, le modèle B voit la sortie de A et l’améliore, le modèle C voit la sortie de B et produit la version finale. Chaque modèle annonce sa contribution en une ligne. Livre le prompt consolidé et ce que le défi a changé.': '.\nRun 3 models in relay: model A writes a first answer, model B sees A’s output and improves it, model C sees B’s output and produces the final version. Each model states its contribution in one line. Deliver the consolidated prompt and what the challenge changed.',
  'Skill feedback-miner — lis ~/.dsh/kybernos/quality/feedback.jsonl (pouces 👎 captés, ': 'Skill feedback-miner — read ~/.dsh/kybernos/quality/feedback.jsonl (thumbs 👎 captured, ',
  ' derniers jours ; retrouve le texte des messages dans les journaux de session via messageId), regroupe les causes en 3 problèmes au plus, cite les sessions concernées, puis propose pour chacun une modification concrète du prompt ou de la skill concernée (avant/après).': ' last days; recover the message text from the session journals via messageId), group the causes into at most 3 problems, cite the sessions involved, then propose for each a concrete change to the prompt or skill (before/after).',
  ' chargés (soit ': ' loaded (i.e. ',
  ' messages échangés et ': ' messages exchanged and ',
  ' utilisateurs suivis dans les séries.': ' users tracked in the series.',
  ' rôles listés, ': ' roles listed, ',
  ' réserves de sources': ' source caveats',
  ' réserve de sources': ' source caveat',
  ' réserves ouvertes': ' open caveats',
  ' réserve ouverte': ' open caveat',
  'aucune section budget pour ce projet': 'no budget section for this project',
  'aucune deadline déclarée': 'no deadline declared',
  'Aucun budget déclaré (pas de section budget) — ': 'No budget declared (no budget section) — ',
  'Budget déclaré : ': 'Declared budget: ',
  ' — ': ' — ',
  'Équipe non liée à la session : ': 'Team not linked to the session: ',
  '← Préc.': '← Prev.',
