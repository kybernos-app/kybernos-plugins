<!--
  kybernos-full-test-plan.md — LE plan de recette canonique de la plateforme.
  Origine : cahier produit par Antigravity le 2026-12-14 (recette-complete-plateforme.md),
  copié tel quel dans le dépôt pour qu'il vive sous git et ne dépende plus d'un dossier scratch.
  Règle : ce fichier décrit CE QUI DOIT ÊTRE VRAI. Il n'enregistre ni verdict, ni bug, ni axe
  d'amélioration — ceux-là vivent dans la base Tables « Recette bugs » (objets bug, axe,
  proposition_cas). Le plan est gelé pendant une campagne : une modification de cas passe par
  une proposition_cas, validée par le propriétaire, jamais par une réécriture en cours de run.
  Cas hérités de la v3 (1015 cas, identifiants A/H/K/M/...) : archive
  ~/kybernos-archive/recette-2026-12/golden-source/strategie-recette-golden-source.md
-->
# Cahier de Recette Complet & Exhaustif — Plateforme Kybernos / Kaby

> [!IMPORTANT]
> Ce scénario de recette couvre l'intégralité de l'écosystème tel qu'audité dans les dépôts : `kybernos-website`, `kybernos-blog`, `kybernos-help`, `kaby.app` + maquettes `kaby-app`, `kybernos-server`, `kybernos-plugins` (60 paquets), `kybernos-plugins-pro` (2 paquets), `kybernos-desktop` et `kybernos-mobile`.
> Il intègre le parcours utilisateur complet (découverte → local → compte → Kaby/remote/messageries → Cloud Computer → parrainage/Yopmail → abonnements/facturation → Cloud GPU & pages compte → créations/automations/équipes → reproduction des showcases `kaby.app`).

---

## 0. Préparation, Périmètre & Jeux de Test

### 0.1 Surfaces auditées
| Surface | Origine / Cible | Rôle |
|---|---|---|
| Site vitrine | `https://kybernos.app` (`kybernos-website`) | Vitrine, tarifs, catalogue modèles/plugins/intégrations, téléchargement, légal |
| Vitrine Kaby & Maquettes | `https://kaby.app` + `kaby-app/design/*.dc.html` | Showcase grand public, téléphone interactif (4 onglets + 8 scènes) |
| Blog | `kybernos-blog` *(actuellement configuré sur `blog.kybernos.dev`)* | 12 articles SEO & FAQ |
| Centre d'aide | `https://help.kybernos.app` (`kybernos-help`) | 15 catégories, 76 articles en 4 langues (EN, FR, ZH-CN, AR) |
| Serveur & Portail Compte | `https://server.kybernos.app` / `https://api.kybernos.app` (`kybernos-server`) | Auth, `/account`, `/start`, `/signin`, `/console`, `/admin`, `/legal/*`, `/s/*`, Cloud Computer, Stripe |
| Application locale | `kybernos-desktop` / CLI `dsh web --port 3080` + 60 plugins (`kybernos-plugins` + `pro`) | Workspace complet, mode Kaby, créations, automations, Agent Teams, connecteurs |
| Mobile / Remote | `kybernos-mobile` + PWA `/__kb/` & `/__kb/kaby/` | App compagnon, mode Kaby, télécommande QR E2E |

### 0.2 Matériel & Comptes de Test Requis
- [ ] **Poste principal** : macOS / Windows / Linux (navigateur à jour + outils développeur pour émulation responsive `375×812`, `768×1024`, `1440×900`).
- [ ] **Smartphone réel** (iOS ou Android) avec **connexion 4G/5G distincte du Wi-Fi du poste** (indispensable pour tester le parrainage sans déclencher le filtre `same_network`).
- [ ] **Adresses e-mail** :
  - `Compte A` (Principal / Parrain) : e-mail réel standard (ex. Gmail ou pro).
  - `Compte B` (Filleul valide / Membre équipe) : e-mail réel distinct (ne pas utiliser un alias `+tag` ou pointé du Compte A, sauf pour le test anti-abus).
  - `Compte C` (Test mail jetable) : adresse `@yopmail.com` (et optionnellement `@yopmail.fr` ou sous-domaine `x.yopmail.com`).
- [ ] **Moyens de paiement** : carte Stripe test (mode test) ou carte réelle + 2e carte pour tester le changement de moyen de paiement et un cas 3DS / refus.
- [ ] **Comptes tiers pour connecteurs** : Gmail/Outlook de test, Google Calendar, Telegram (`@BotFather` pour bot perso + compte perso), WhatsApp (numéro secondaire recommandé pour le test Beta), clé API LLM externe (OpenAI/Anthropic/Gemini) + Ollama local, clés Modal / Vast.ai (si test Cloud GPU BYO).

### 0.3 Grille Transversale (à contrôler sur CHAQUE écran)
Pour chaque page/écran parcouru dans les phases 1 à 12, vérifier systématiquement ces 6 axes :
1. **Cliquabilité intégrale** : chaque lien, bouton, onglet, menu, carte, icône et CTA réagit sans erreur console, sans `404`, sans état bloqué ni double action.
2. **Pleine page & Responsive** : vérifier `1440px` (desktop large), `1024px` (tablette paysage), `768px` (tablette portrait), `375px` (mobile) — aucun débordement horizontal, aucun texte tronqué/chevauché, cibles tactiles confortables (`≥ 40px`), tiroirs/modales fermables (Escape + clic extérieur + bouton Retour).
3. **Thème Clair / Sombre / Auto & Couleurs** : basculer Light ↔ Dark ↔ System ; vérifier l'absence de flash blanc au rechargement, la cohérence des contrastes texte/fond/badges, et le maintien du thème après rafraîchissement (`F5`).
4. **Langue & Cohérence lexicale** : tester **FR** et **EN** (plus **AR RTL** et **ZH** là où disponibles) ; relever tout mélange de langues non traduit, de devise (`€` vs `$`), ou de nommage (`Kaby` vs `Kyby`, `Crédits` vs `Dollars`).
5. **Compréhension « Non-Développeur »** : un utilisateur métier non technique comprend-il immédiatement ce que fait l'écran, ce qui va se passer avant de cliquer, et comment revenir en arrière ? L'interface est-elle épurée et non surchargée ?
6. **Logique d'ensemble** : les promesses (site, tarifs, `kaby.app`, doc) correspondent-elles exactement au comportement réel de l'application ?

---

## 1. Points de Vigilance & Écarts Déjà Repérés dans le Code (À Confirmer en Recette)

> [!WARNING]
> L'audit du code a mis en évidence **7 écarts majeurs** entre les attentes produit/marketing et l'implémentation actuelle. Le testeur doit explicitement les constater, les documenter avec captures, et les remonter pour arbitrage.

| # | Sujet | Constat dans le code | Impact Recette |
|---|---|---|---|
| **V1** | **Yopmail & mails jetables** | `disposable-domains.ts` (~9 210 domaines dont `yopmail.com/.fr/.net`) **NE bloque PAS la création de compte** à l'inscription ; il bloque uniquement le **crédit de bienvenue** (`email_not_accepted`) et le **parrainage** (`403 email_not_accepted`). | Si le comportement attendu est d'empêcher la création du compte sur Yopmail, **ouvrir un bug P1**. Tester les deux niveaux (inscription + parrainage). |
| **V2** | **Homogénéité des devises (`€` vs `$`) & TVA** | Sur `kybernos.app/pricing` en FR : tarifs des plans en **`€`** (parité 1:1) avec mention « TVA incluse », mais les budgets d'usage (`$13/$3/$2/$1`, `$78`, etc.) restent en **`$US`**. Sur `kaby.app` : anglais + **`$` uniquement**, défaut **Annuel** (vs **Mensuel** sur `kybernos.app`), sans mention TVA, et la démo téléphone mélange `$` et `€` (`€340.00`, `€12.00`). | Incohérence directe à vérifier et arbitrer (devise unique par locale, défaut mensuel/annuel aligné). |
| **V3** | **Domaine du Blog & liens orphelins** | `kybernos-blog` est configuré sur **`blog.kybernos.dev`** avec tous ses CTA vers **`kybernos.dev` / `www.kybernos.dev`**. De plus, `kybernos.app` ne contient **aucun lien** vers le Blog ni vers le Centre d'aide (`help.kybernos.app`). | Vérifier les redirections réelles en prod ; signaler l'absence de navigation vers Blog/Help. |
| **V4** | **Vocabulaire Help (`Kyby` / `crédits`)** | Les 76 articles de `kybernos-help` utilisent **`Kyby`** (et non `Kaby`) et **`crédits`** (alors que site & serveur utilisent des **budgets en dollars**). | Relever les incohérences de compréhension pour un nouvel utilisateur. |
| **V5** | **Hôtes `server.kybernos.app` vs `api.kybernos.app`** | Les CTA du site (`Sign in`, `Get started`) pointent vers `server.kybernos.app`, tandis que les redirections `vercel.json`, les pages légales et Help pointent vers `api.kybernos.app`. | Vérifier qu'aucun cookie de session ni redirection ne se casse entre les deux hôtes. |
| **V6** | **Showcases `kaby.app` vs Réalité App** | La démo téléphone de `kaby.app` montre des fonctions marquées `Coming soon` ou non déployées en local : **réponse téléphonique entrante PSTN**, **appel sortant autonome**, **NFC Tap-to-Pay**, **cold-calling 20 prospects**, **carte bancaire Kaby `•• 4242`**, **SMS clients**, **appel Full Agent Cartesia** (route serveur non déployée) et **Front Desk vocal/WhatsApp**. | Consigner précisément ce qui est reproductible aujourd'hui vs bloqué/mocké dans la Phase 12. |
| **V7** | **Features derrière drapeaux / branches** | 4 modules sont grisés **« Experimental »** (`kybernos-auto`, `kybernos-knowledge`, `kybernos-pulse`, `templates`). Le serveur **GPU Kybernos managé** vit sur la branche `gpu-capabilities` (non mergée sur `dev`), et plusieurs canaux (`telegram_enabled`, `whatsapp_enabled`, `computers_enabled`, `calls_enabled`, `mcp_kaby_enabled`) dépendent de kill-switches admin. | Noter l'état exact de chaque drapeau sur l'environnement testé avant de conclure à un bug. |

---

## Phase 1 — Site Vitrine (`kybernos.app`), Conditions, Tarifs & Homogénéité

### 1.1 Navigation Globale, Bannière, Header, Footer & 404
- [ ] **T01.1 — Bannière supérieure Kaby** : vérifier l'affichage, le clic vers `https://kaby.app`, et la fermeture (persiste dans la session, réapparaît en nouvelle session).
- [ ] **T01.2 — Header sticky & menus déroulants** : tester chaque entrée :
  - Logo → `/`
  - Menu `Product` (2 sections + `All features` + `Download`)
  - `Kaby` (lien externe vers `kaby.app`)
  - Menu `Use cases` (les 9 métiers)
  - `Pricing` → `/pricing`, `Enterprise` → `/enterprise`
  - Boutons `Sign in` (`server.kybernos.app/signin`) et `Get started` (`/pricing`)
- [ ] **T01.3 — Sélecteur de langue (Header + Footer)** : basculer `English` → `Français` → `العربية` (vérifier passage complet en **RTL** et alignements) → `中文`. Tester aussi `?lang=fr` en URL et le maintien au rechargement.
- [ ] **T01.4 — Mode Clair / Sombre** : basculer le bouton thème, recharger la page (aucun flash blanc en mode sombre), vérifier contraste de chaque section et carte illustrée.
- [ ] **T01.5 — Responsive & Menu Burger** : passer sous `1200px` (apparition burger), sous `768px`, puis sous `400px` (`Sign in` passe dans le tiroir). Ouvrir/fermer tous les accordéons du menu mobile.
- [ ] **T01.6 — Footer & Page 404** : cliquer chaque lien des 5 colonnes (`Products`, `Features`, `Use cases`, `Company` + GitHub, `Legal`). Tester une URL inexistante `/page-inexistante` → page 404 propre + bouton retour `/`.
- [ ] **T01.7 — Redirections historiques** : tester `/about`, `/cloud-computers`, `/kaby-connect`, `/kaby-mcp`, `/kaby-link`, `/kaby` (redirige vers `kaby.app`), `/legal/cookies` (→ privacy), `/workspace` (→ `/download`).

### 1.2 Parcours Page par Page (Clic sur chaque élément interactif)
- [ ] **T01.8 — Accueil (`/`)** : tester les 9 scènes du Showcase interactif (`kaby`, `coding`, `computer`, `sales`, `support`, `finance`, `collab`, `delegation`, `skills`) et les popups d'approbation ; vérifier tous les CTA (`Get started`, `Install locally`, Cloud, Connect, MCP).
- [ ] **T01.9 — Pages Produit** : parcourir intégralement et tester les interactivités sur :
  - `/kybernos-desktop` (bandeau OS, explorateur interactif des 43 plugins, tableau comparatif, FAQ)
  - `/features` (les 5 filtres `Build`, `Create`, `Automate`, `Connectors`, `Capabilities`, chargement images `.webp`)
  - `/automation` (maquette interactive cliquable)
  - `/ai-agent-teams` (lecteur animé, liens `arxiv.org`, démos audit/coût)
  - `/business` (maquettes métiers interactives)
  - `/kybernos-cloud` (explication veille vs always-on, FAQ)
  - `/kybernos-connect` (ancres `#messaging` + formulaire waitlist WhatsApp/Slack/Teams, `#mcp` + copie URL MCP)
- [ ] **T01.10 — Catalogues dynamiques** :
  - `/models` : vérifier le chargement live (529 modèles), recherche, filtres, pagination, scores Epoch ECI et indicateurs ZDR.
  - `/plugins` & `/plugins/[id]` : filtrer par catégorie, ouvrir plusieurs fiches des 43 plugins, vérifier les captures d'écran (jusqu'à 4 par plugin), version `v0.1.3`, compatibilité DSH et compréhension non-dev.
  - `/integrations` : tester recherche, les 10 catégories, bouton « Show more » (lots de 60). *(Noter que la page est en anglais fixe — vérifier si cohérent en mode FR).*
  - `/use-cases` & les 9 pages `/use-cases/[slug]` (`sales`, `marketing`, `operations`, `learning`, `hr`, `research`, `it`, `customer-support`, `customer-success`).
- [ ] **T01.11 — `/enterprise` & `/contact`** : tester la maquette de console admin interactive sur `/enterprise`, soumettre les deux formulaires (vérifier validation champs invalides, confirmation, et que `/contact` envoie `source: "contact"` si le correctif `fix0114` est déployé) + lien `mailto:contact@kybernos.app`.

### 1.3 Audit Strict des Tarifs, Devises & Conditions Légales
- [ ] **T01.12 — Homogénéité des prix & devises (`/pricing`)** :
  - Basculer `Individual` ↔ `Team` et `Monthly` ↔ `Annual` (vérifier remise **-20%** exacte sur chaque niveau).
  - Vérifier chaque chiffre affiché en **FR** et en **EN** :
    - **Free** : `0 €` / `$0` + crédit de bienvenue + modèles gratuits + Cloud Computer en veille.
    - **Plus** : `24 €` / `$24` mensuel | `19 €` / `$19` annuel (enveloppes `$13 / $3 / $2 / $1`).
    - **Pro** : `49 €` / `$49` mensuel | `39 €` / `$39` annuel (enveloppes `$28 / $6 / $3 / $2`).
    - **Max** : tester les **4 paliers** du menu déroulant (`$78` → `98/78`, `$150` → `188/150`, `$250` → `313/250`, `$500` → `625/500`, pool unique).
    - **Team** & **Team Max** : tester le compteur de sièges (`2` à `999`, défaut `5`), calcul total, + cartes *Your own server* (à partir de `19 € / $19` dès 50 utilisateurs) et *Enterprise*.
    - **Top-Ups** : minimum `10 €` / `$10`, validité 12 mois, lien vers `signin?next=topup`.
  - **Vérification critique devises** : relever en FR le mélange **`€`** (prix du plan + top-up) vs **`$US`** (enveloppes mensuelles), vérifier la présence de « TVA incluse / VAT included » et la clarté des limites de rythme (**8,5% / 5h**, **12,5% / 24h**, **25% / 7j**).
  - Vérifier que chaque CTA transmet bien les paramètres `?plan=&level=&interval=&seats=` vers `/start`.
- [ ] **T01.13 — Conditions Légales (`/legal` & `/legal/*`)** :
  - Ouvrir les **6 documents** depuis `/legal` et le footer : `terms` (CGU/CGV), `privacy`, `legal-notice`, `dpa`, `acceptable-use`, `subprocessors`.
  - Vérifier l'ouverture en FR et EN (`?lang=fr|en`), l'absence d'erreurs, le sommaire collant (replié en accordéon sous `860px`), le mode sombre automatique, l'impression (`Ctrl+P`), et la cohérence des mentions (devises, droit applicable, sous-traitants listés vs réels : Fly, Stripe, Vercel, Composio, Telnyx, Resend, Modal, etc.).

---

## Phase 2 — Blog (`kybernos-blog`) & Centre d'Aide (`kybernos-help`)

- [ ] **T02.1 — Découvrabilité** : vérifier depuis `kybernos.app` s'il existe un lien vers le Blog ou vers Help (écart **V3** connu).
- [ ] **T02.2 — Audit du Blog** :
  - Charger la page d'accueil et ouvrir plusieurs des **12 articles** (`/blog/agent-team-vs-single-assistant/`, `/blog/automate-invoicing/`, etc.).
  - Cliquer sur les liens Header (`Home`, site principal), Footer, et les CTA de fin d'article : **vérifier s'ils pointent vers `kybernos.dev` au lieu de `kybernos.app`** (écart **V3**).
  - Vérifier les tags (non cliquables), l'absence de recherche, l'absence de mode sombre et de version FR, le responsive (`640px`, `1024px`), et les balises SEO (`sitemap-index.xml`, `robots.txt`).
- [ ] **T02.3 — Audit du Centre d'Aide (`help.kybernos.app`)** :
  - Vérifier la redirection automatique de `/` selon la langue du navigateur vers `/en/`, `/fr/`, `/zh-cn/`, `/ar/`.
  - Tester le **sélecteur de langue** (4 langues complètes sur les 76 articles, dont **AR RTL**).
  - Tester le **sélecteur de thème 3 états** (`Auto / Light / Dark`) et sa persistance.
  - Tester la **barre de recherche** (mots-clés simples, multi-termes, accentués FR, aucun résultat, limite à 8 résultats).
  - Parcourir les **15 catégories** (ex. `get-started`, `install`, `features`, `use-kybernos`, `kyby-on-telegram`, `computers`, `create-with-kybernos`, `models-and-budget`, `team-and-workspace`, `plans-and-billing`, `troubleshooting`, `faq`).
  - **Contrôle de cohérence** : noter les divergences `Kyby` vs `Kaby`, `crédits` vs `budget en dollars`, liens vers `api.kybernos.app/account` vs `server.kybernos.app`, et l'exactitude des instructions d'installation / dépannage.
  - Tester le responsive sous `860px` (passage de la barre latérale en menu `<details>`).

---

## Phase 3 — Installation Locale & Premier Lancement (`kybernos-desktop` & CLI)

- [ ] **T03.1 — Page `/download`** :
  - Vérifier la détection automatique de l'OS (`macOS`, `Windows`, `Linux`), la mention explicite « pas encore d'app mobile », les onglets de commande avec bouton **Copier**, le guide `start.md`, le lien migration, et le prompt d'installation par agent IA.
- [ ] **T03.2 — Installation Locale** :
  - **Voie A (App Desktop `kybernos-desktop`)** : télécharger et installer `.dmg`/`.zip` (macOS), `.exe` (Windows) ou `.AppImage`/`.deb` (Linux). Lancer l'app : vérifier que l'utilisateur non-dev n'a aucun terminal à ouvrir, que la fenêtre s'ouvre proprement sur loopback, et tester le diagnostic / réparation automatique en cas d'arrêt du moteur.
  - **Voie B (CLI `kybernos-plugins`)** : tester `./kybernos-install --dry` (aucune modification disque), puis `./kybernos-install` (vérification empreintes, snapshot `~/.dsh`, démarrage DSH, option autostart / icône Applications).
- [ ] **T03.3 — Sécurité de démarrage & Diagnostics** :
  - Ouvrir `http://127.0.0.1:3080/` **sans token** → doit renvoyer `401` (sécurité loopback).
  - Ouvrir via l'URL signée `?token=…` → session établie, token purgé de l'URL.
  - Tester `node scripts/dsh-lifecycle.mjs doctor` et vérifier le mode sans échec (`safe-mode on/off`).
- [ ] **T03.4 — Onboarding « Premier Lancement » (7 étapes)** :
  - Tester le sélecteur de langue dans l'en-tête d'onboarding (**EN, FR, ES, AR RTL**).
  - Étape 1 : vérifier l'option « J'ai déjà Kybernos en ligne » vs « Sur cet ordinateur ».
  - Étape 2 : tester les parcours **Sans compte** (« Autres façons de démarrer ») :
    - Saisie d'une clé API (Anthropic/OpenAI/Gemini/DeepSeek) : tester clé invalide (message clair) puis clé valide.
    - **Ollama local** : vérifier la détection RAM/puce, la suggestion et le téléchargement d'un modèle avec barre de progression et bouton Annuler.
    - « Passer pour l'instant ».
    - Vérifier que les boutons Google/Apple affichent bien « Bientôt » (si encore grisés).
  - Étapes 3 à 7 : *Pour moi / Pour mon équipe* → choix parmi les **12 thèmes métiers** (avec illustrations) ou texte libre + lookup de domaine (doit demander confirmation avant sauvegarde) → Kit de démarrage (skills, équipes, automations créées **éteintes par défaut**) → Connexion d'outils optionnelle → Lancement de la première tâche dans Kaby.
  - Vérifier ensuite dans **Paramètres › À propos › Rejouer l'accueil** que l'onboarding peut être relancé sans casser la config.

---

## Phase 4 — Tour Exhaustif de l'App Locale, UI, Plugins & Ergonomie Non-Dev

### 4.1 Barre Latérale, Recherche & Zone de Chat
- [ ] **T04.1 — Barre latérale gauche** : cliquer sur chaque élément et vérifier son état :
  - Logo / repliement de la barre latérale
  - **Recherche partout (`⌘K` / `Ctrl+K`)** (`kybernos-search`) : rechercher un message, un skill, une mémoire, une création, une automation, une équipe.
  - Bouton **Nouveau chat** → vérifier le Hero avec les 7 types de créations + bouton « Plus », les cartes exemples (lecteur audio, aperçu vidéo, schéma App) et l'état Cloud Computer.
  - Toutes les entrées de menu : **Kaby**, **Automations**, **Connecteurs / Apps**, **Skills**, **Équipes d'agents IA**, **Créations**, **Documents**, **Tableaux de bord**, **Apps/Tables**, **Accueil / Front desk**, **Maquettes**.
  - Bloc **Apps épinglées**, **Barre d'objectif en cours**, liste des **Workspaces / dossiers privés** (`kybernos-multi-device`) et **Conversations**.
  - Pied de barre latérale : **Carte Compte**, **Bascule Clair/Sombre/Système**, **Cloche de notifications**, **Feedback**, **Aide**.
- [ ] **T04.2 — En-tête de chat, Messages, Composer & Panneau droit** :
  - Header : bouton **Appel** (audio + menu vidéo/réglages), menu **Outils (`+` / `…`)** (Assistant de réunion, Envoyer un message à un autre chat, Partager Journal, Copier ID, Plein écran), onglets **Chat / Crew / Runs**.
  - Messages : **Réactions emoji** (`kybernos-reactions`), **Lire à voix haute** + bouton Stop global, notation (pouces mobile / 5 étoiles desktop), pilule **« Noté : … » + Annuler** (mémoire), blocs code **Terminal** avec bouton `▶ Run` (`kybernos-terminal`), diagrammes **Mermaid**, puces **Liens/Références** (`kybernos-refs`), **Cartes interactives** (`kybernos-carte`).
  - Composer : **Dictée vocale**, déclencheur **`/` Commandes** (`kybernos-slash`), sélecteur d'artefacts, sélecteur de modèles, mode de permission (`Workspace Write` / `Full access`), réorganisation par glisser-déposer des messages en file (`kybernos-flow`).
  - Dock sous le composer : puces **Changements Git** (`kybernos-changes` avec bascule *Simple / Développeur*), **Utilisation** (`kybernos-usage`), **Auto** (si activé), **GPU** (si Max + Pro).
  - Panneau droit : vérifier chaque onglet lorsqu'il s'ouvre (**Résumé**, **Kaby**, **Dashboard**, **Slides**, **Motion**, **Modeleur**, **Base de données**, **Fichiers / Éditeurs Office**, bouton **App ⤓** sur macOS arm64).

### 4.2 Paramètres Plein Écran & Catalogue des 60+ Plugins
- [ ] **T04.3 — Fenêtre Paramètres plein écran** :
  - Tester la **barre de recherche intégrée** (déplie automatiquement les bons groupes et filtre les cartes).
  - Ouvrir **chaque entrée racine** : *Général*, *Mon compte*, *Parrainage*, *Télécommande (Remote control)*, *Kybernos Connect*, *Fournisseurs & Modèles IA*, *Utilisation*, *Appels Audio & Vidéo* (+ *Cloud GPU* si Pro).
  - Ouvrir **chaque accordéon** (vérifier qu'un seul reste ouvert à la fois et que l'état est mémorisé) :
    - **Agents** : Kaby, Workers, Automations, Commandes (`/`), Préréglages
    - **Outils** : Skills, Outils, Connecteurs, Kaby MCP, Coffre-fort (Vault), Recherche web
    - **Mémoire & Contexte** : Mémoire & leçons (vérifier détection doublons + corbeille 30j/Annuler), Skills appris, **Atlas** (générer la carte d'architecture et vérifier la détection de liens cassés)
    - **Voix** : Synthèse vocale (TTS) & Dictée (STT)
    - **Apparence** : Thème, Langue, Templates (si actif)
    - **Système** : **Journal d'activité** (`kybernos-log` — vérifier qu'on voit chaque appel sortant sans fuites de secrets), **Kybernos Suite**, Plugins natifs (vérifier bandeau retour `← Paramètres`), Serveurs, **À propos**.
- [ ] **T04.4 — Kybernos Suite & Cycle de vie des plugins** :
  - Vérifier les **6 plugins Socle** (actifs, non désactivables).
  - Tester l'activation/désactivation d'un **satellite actif** (ex. `kybernos-reactions`) et d'un **satellite inactif par défaut** (ex. `kybernos-vault`, `kybernos-slides`, `kybernos-door`) → vérifier que DSH ne plante jamais et que l'UI se met à jour proprement.
  - Vérifier que les **4 modules expérimentaux** (`kybernos-auto`, `kybernos-knowledge`, `kybernos-pulse`, `templates`) apparaissent bien **grisés « Experimental »** et verrouillés (`403`).
  - Vérifier le contrôle de mise à jour signé en un clic.
- [ ] **T04.5 — Thèmes, Personnalisation, Langues & Accessibilité** :
  - Tester les **12 thèmes** (3 généraux : `Assistant`, `Cowork`, `Creator` + 9 métiers : `edu`, `sante`, `immo`, `droit`, `fin`, `com`, `mkt`, `dev`, `recrutement`) avec aperçu bureau/téléphone, bouton **Utiliser**, **Annuler** (40 étapes) et **Kit de démarrage**.
  - Tester le mode **Personnaliser** (6 ambiances, « Surprends-moi ») et les **11 onglets de l'éditeur Avancé** (*Couleurs, Lettres [26 polices dont Figtree hors-ligne], Formes, Arrière-plan/Verre, Effets, 21 jeux d'icônes, Menu [réordonner/masquer/renommer], Animation, Accessibilité, Import/Export JSON-YAML-CSS, Galerie 20 thèmes*).
  - Tester **Paramètres › Langue** : basculer EN/FR/ES/AR, puis lancer une **traduction LLM** sur une langue tierce (ex. Italien ou Allemand) → vérifier progression dans la cloche, Pause/Reprise, et persistance après reload.
- [ ] **T04.6 — Sécurité Locale (`kybernos-guard`)** :
  - Demander à l'assistant une commande à risque (ex. `rm -rf` ou lecture/envoi d'une variable secrète `.env` via `curl`) → vérifier blocage instantané ou demande de confirmation explicite.

---

## Phase 5 — Création de Compte, Sécurité, Profil & Consommation des Modèles

- [ ] **T05.1 — Création de compte (OTP 6 chiffres & Social)** :
  - Aller sur `https://server.kybernos.app/start` (ou depuis l'app locale) avec `Compte A`.
  - Vérifier la réception de l'e-mail OTP 6 chiffres (langue FR/EN cohérente), expiration 10 min, erreur après saisie erronée (5 essais max), anti-énumération si e-mail existant.
  - Tester la connexion via **Google / Google One Tap** et **Apple** : vérifier qu'un compte existant avec le même e-mail n'est **jamais fusionné automatiquement** mais affiche `link_required`.
  - Vérifier le débitage du **crédit de bienvenue** (s'il est activé sur le serveur) dans `/account#plan` et `#activity`.
- [ ] **T05.2 — Sécurité du compte (`/account#overview` & `#devices`)** :
  - Définir un premier mot de passe (tester `< 10` caractères → refus ; `≥ 10` caractères → accepté).
  - **Changer le mot de passe** : vérifier demande de ré-authentification forte (fenêtre 15 min), puis vérifier que **toutes les autres sessions navigateur, appareils appairés et clés API sont immédiatement révoqués**.
  - Tester « Mot de passe oublié » par OTP 6 chiffres.
  - Activer la **2FA TOTP** : scanner QR, sauvegarder les 10 codes de secours (`xxxxx-xxxxx`), se déconnecter et tester reconnexion avec code TOTP puis code de secours.
  - Vérifier la règle : impossible de délier la dernière méthode de connexion (`409 last_sign_in_method`).
  - Dans `#devices` : voir sessions actives, appareils DSH/mobile appairés et assistants MCP OAuth ; révoquer un appareil et vérifier sa déconnexion immédiate.
- [ ] **T05.3 — Appairage App Locale ↔ Compte Cloud** :
  - Connecter l'app locale via OTP intégré (et tester le repli Device Code `/cloud/cli/activate`).
  - Vérifier l'import automatique du catalogue `kybernos/*` (chat + image/vidéo/audio) et l'acceptation des conditions des modèles `$0` gratuits (`kybernos-free-llms`).
- [ ] **T05.4 — Test des Modèles & Suivi de Consommation** :
  - Lancer des requêtes sur au moins : 1 modèle `$0` gratuit, 1 modèle Cloud payant (Vercel Gateway / Kybernos), 1 modèle BYOK (clé perso), 1 modèle local Ollama, et 1 génération média (image/voix).
  - Comparer la consommation dans :
    1. La puce **Utilisation** sous le composer + **Paramètres › Utilisation** (fenêtres glissantes **5h / 7j / 30j** en `%` pour le plan Kybernos + ventilation en coût réel pour clés perso/local + plafond d'alerte).
    2. Le portail web `/account#usage` et `/account#activity` (journal entrées/sorties, consommation par jour/enveloppe/modèle).
  - Vérifier la cohérence mathématique, la fraîcheur des chiffres, et l'absence de valeur négative ou bloquée.

---

## Phase 6 — Mode Kaby, Personnalisation, Télécommande (Remote) & Messageries

### 6.1 Mode Kaby & Personnalisation
- [ ] **T06.1 — Bascule entre les 3 modes d'affichage** :
  - Basculer **Cowork (Complet)** ↔ **Assistant (Mode Kaby / `locked-simple`)** ↔ **Creator (`locked-creator`)**.
  - En **Mode Kaby (Assistant)** : vérifier que le menu est épuré (Automations/Rappels, Apps/Connecteurs, Dossier Kaby — zéro surcharge dev), que les paramètres sont simplifiés sur mobile (5 sections : Thème, Langue, Mémoire & leçons, À propos, Kaby), et que les actions sur messages apparaissent au tap.
  - Vérifier la persistance du mode choisi après rafraîchissement et entre onglets.
- [ ] **T06.2 — Personnalisation de Kaby (Paramètres › Kaby)** :
  - Parcourir les **5 onglets** : *Identité* (renommer Kaby → vérifier que le placeholder du composer devient « Demander à \<nom\> » et que Kaby se présente sous ce nom ; tester les **6 avatars SVG** `Classic, Pebble, Spark, Night, Sprout, Scholar` + portrait personnalisé/généré), *Voix* (écouter aperçu TTS + enregistrer échantillon vocal), *Appels vidéo*, *Travail* (carte **Réveils automatiques** toutes les 4h sur `todo.md`), *Permissions* (tester les 4 niveaux `Off / Prudent / Standard / Intensif` et plafonds quotidiens).

### 6.2 Remote Control (Télécommande Téléphone)
- [ ] **T06.3 — Appairage QR E2E (Paramètres › Remote control)** :
  - Générer le QR code (validité 5 min) depuis l'app locale.
  - Scanner avec le smartphone (sur 4G ou Wi-Fi) → ouvrir la PWA `/__kb/` et `/__kb/kaby/`.
  - Vérifier le **code de vérification SAS à 4 chiffres** affiché des deux côtés et confirmer l'appairage.
  - Tester le pilotage depuis le téléphone : envoyer un message, consulter une création, approuver une action, basculer Dark/Light, installer la PWA sur l'écran d'accueil.
  - Révoquer l'appareil depuis le PC → vérifier coupure immédiate sur le téléphone.
  - *(Si le relais distant n'est pas encore déployé sur l'environnement cible, vérifier que le message d'état est clair et compréhensible pour un non-dev.)*

### 6.3 Connexions Telegram, WhatsApp & Canaux (`Kybernos Connect`)
- [ ] **T06.4 — Telegram (Bot partagé & Bot personnel)** :
  - Ouvrir **Paramètres › Kybernos Connect** : tester l'appairage au bot partagé par QR/lien (`https://t.me/<bot>?start=pair_…`) ou par code.
  - Envoyer un message texte et une photo sur Telegram → vérifier la réponse de Kaby, la synchronisation avec l'historique et le routage vers l'ordinateur choisi (*Cet ordinateur* vs *Cloud Computer*).
  - Configurer un **Bot Telegram personnel** (token `@BotFather`) → vérifier qu'il répond au propriétaire uniquement, et tester réactions/réponses/mode silencieux (mute).
- [ ] **T06.5 — WhatsApp (Partagé & Numéro personnel Beta)** :
  - Tester l'appairage au canal WhatsApp partagé (`wa.me/…`) : envoi message, réception réponse, approbation d'action.
  - Tester la configuration d'un **numéro WhatsApp personnel (Beta)** : vérifier l'affichage obligatoire de l'**avertissement de risque de bannissement** (FR/EN), le scan QR, le fonctionnement sur l'ordinateur local puis sur un Cloud Computer always-on, et le bouton de déconnexion/mute.
- [ ] **T06.6 — Canaux « Bientôt »** : vérifier que WeChat / iMessage / Slack / Teams affichent clairement leur statut « Bientôt » sans lien cassé.

---

## Phase 7 — Mode Cloud Computer (Veille à la Demande & Ouvert 24/7)

> [!TIP]
> L'objectif ici est de **rejouer l'essentiel du parcours local à 100 % sur le Cloud Computer**, en validant à la fois le mode **réveil à la demande** et le mode **toujours ouvert (24/7)** demandé par l'utilisateur.

- [ ] **T07.1 — Création & Nommage (`/name`, `/opening`, `/account#computers`)** :
  - Créer un Cloud Computer personnel, choisir son nom (`<nom>.kaby.app`), tester un nom réservé ou `< 3` caractères (refus clair), vérifier le changement de nom (possible 1 fois immédiatement puis verrouillé 30 jours).
  - Vérifier le choix des **specs** (`1x1g`, `1x2g`, `2x4g`), **disque** (`2 / 10 / 25 / 50 Go` — vérifier les limites sur plan Free : max `1 Go RAM / 2 Go disque` et 1 machine) et des **17 régions** (ex. `cdg` Paris / `ams` Amsterdam).
  - Ouvrir l'instance dans le navigateur via ticket à usage unique (vérifier origine dédiée `<nom>.<domaine>`, chargement fluide de toute l'interface DSH, responsive et Dark/Light).
- [ ] **T07.2 — Mode Veille / Réveil à la Demande (`sleep`)** :
  - Régler `idle_suspend_seconds` (ex. `60s`), laisser l'instance inactive → vérifier le passage en état **`suspended`**.
  - Rouvrir l'URL ou envoyer un message (ou déclencher via Telegram/WhatsApp) → mesurer le temps de réveil (**cible ~1 s à quelques secondes**), vérifier que la conversation et les fichiers sur `/data` sont **100 % intacts**.
  - Tester les boutons manuels **Suspendre** et **Réveiller / Reprendre**.
- [ ] **T07.3 — Mode Toujours Ouvert 24/7 (`always` / Always-On)** :
  - Sur plan **Free** : vérifier que l'option `Always-on` est bloquée/propose un upgrade clair.
  - Sur plan **Plus / Pro** (1 machine always-on) ou **Max** (jusqu'à 3) : basculer la machine en mode **`always`**.
  - Vérifier qu'elle reste disponible 100 % du temps sans mise en veille, que l'action `Suspend` renvoie un refus propre (`409 always_on`), et que les **Automations planifiées**, **Webhooks entrants** (tester création `hk_…`, secret `whsec_…` affiché 1 seule fois, rotation, pause) et **Telegram/WhatsApp** s'exécutent même navigateur fermé.
- [ ] **T07.4 — Parité Fonctionnelle Cloud vs Local** :
  - Rejouer sur le Cloud Computer : chat + modèles + suivi de conso, mode Kaby, créations + partage `<slug>.kaby.app`, connecteurs OAuth, mémoire, thèmes, langue.
  - Tester le sélecteur **« Où Kaby travaille »** (*Cet ordinateur* ↔ *Cloud Computer*).
- [ ] **T07.5 — Administration, Sécurité & Résilience de l'Instance** :
  - Tester le contrôle **Réseau sortant (egress)** : `closed` (bloqué) / `list` (liste blanche max 20 hôtes) / `public`.
  - Fixer un **budget mensuel par machine** et vérifier la mise en pause automatique (`paused_reason: "budget"`) puis reprise lorsque le budget revient.
  - Tester **Redimensionner (shape)**, **Copier** (copie config + nouveaux secrets webhook, sans fichiers), **Mise à jour d'image** + **Rollback**, **Réparer** (avec/sans reset profil), et **Supprimer** (confirmation + destruction propre).

---

## Phase 8 — Parrainage, Anti-Abus Yopmail & Crédit de Bienvenue

> [!CAUTION]
> **Règle de test réseau** : le serveur bloque le parrainage si le parrain et le filleul partagent la même adresse réseau IP (`409 same_network`). Pour **T08.2**, le filleul (`Compte B`) DOIT utiliser un **autre réseau** (ex. smartphone en 4G/5G hors Wi-Fi).

- [ ] **T08.1 — Récupération du lien & QR de parrainage** :
  - Depuis `Compte A`, ouvrir **Paramètres › Parrainage** (app) et `/account#referral` (web).
  - Copier le code 8 caractères (sans `0/O/1/I`), le lien `/r/{code}` et `/join/{code}`, et scanner le QR code → vérifier redirection propre vers `/account?ref={code}` avec pré-remplissage.
- [ ] **T08.2 — Scénario Parrainage Valide (2 réseaux distincts)** :
  - Sur **réseau différent (4G)**, inscrire `Compte B` (e-mail réel) via le lien de parrainage de `Compte A`, valider son e-mail OTP, et activer/valider le parrainage.
  - Vérifier sur **`Compte A` (Parrain)** :
    - Le filleul apparaît masqué (`b***@***.com`) dans `#referral`.
    - Le montant du crédit parrain est bien crédité dans `credit_balance_usd`, `#plan`, `#activity` (`money_in`) et dans l'app locale.
  - Vérifier sur **`Compte B` (Filleul)** : crédit filleul (et crédit de bienvenue si actif) bien reçu et utilisable sur un appel modèle.
- [ ] **T08.3 — Scénario Invité sur `yopmail.com` (TEST CRITIQUE — écart V1)** :
  - Inviter `Compte C` (`test-kyb-...@yopmail.com`) via le lien de parrainage de `Compte A` (depuis un réseau distinct).
  - **Étape A (Création de compte)** : tenter de créer le compte sur `yopmail.com` et valider l'OTP reçu dans la boîte Yopmail.
    - *Constater et documenter* : l'inscription est-elle bloquée (attente utilisateur) ou autorisée (comportement actuel du code) ?
  - **Étape B (Crédit de bienvenue & Parrainage)** : si le compte est créé, vérifier que le crédit de bienvenue est refusé (`email_not_accepted`), que la validation du code parrain échoue proprement (`403 email_not_accepted`) avec un message clair en FR/EN, et qu'aucun crédit n'est versé ni au parrain ni au filleul.
  - Tester aussi `test@yopmail.fr` et un sous-domaine `test@sub.yopmail.com`.
- [ ] **T08.4 — Matrice Anti-Abus Parrainage** :
  - **Même réseau IP** : tenter un parrainage depuis le même Wi-Fi → refus `409 same_network`.
  - **Auto-parrainage** : `Compte A` saisit son propre code → refus `400 invalid_code`.
  - **Alias e-mail** : inscrire `compteA+test2@gmail.com` (ou avec des points) → canonisation détectée, crédit refusé.
  - **Double parrainage** : `Compte B` tente un second code → refus `409 already_referred`.
  - **Email non vérifié / Compte > 14 jours** → refus `403 email_not_verified` / `409 not_new`.

---

## Phase 9 — Abonnements, Upgrade / Downgrade, Cartes, Top-Up & Équipes

### 9.1 Cycle de Vie Individuel & Facturation (`/account#plan` & `#billing`)
- [ ] **T09.1 — Passage Free → Plus (Mensuel ou Annuel)** :
  - Lancer le checkout Stripe depuis `/account#plan` (et depuis l'app locale).
  - Vérifier la **devise verrouillée** au 1er achat (`€` ou `$`), le calcul de TVA/adresse de facturation, la page de retour `/billing/return?checkout=success` (et tester `?checkout=cancel`).
  - Vérifier le déblocage immédiat des enveloppes Plus (`$13/$3/$2/$1`) et de l'option Cloud Computer `always`.
- [ ] **T09.2 — Upgrade (Plus → Pro → Max `$78` → Max `$150`, ou Mensuel → Annuel)** :
  - Vérifier l'**aperçu avant paiement** (`change/preview`) : montant au prorata clair, date d'effet immédiate (`charged_now`), champ code promo.
  - Confirmer → vérifier facturation immédiate, mise à jour instantanée des budgets (passage des 4 enveloppes séparées au **pool unifié Max**) et déblocage du droit `cloud_gpu`.
- [ ] **T09.3 — Downgrade (Max → Pro → Plus, ou Annuel → Mensuel)** :
  - Vérifier que le downgrade annonce clairement une **prise d'effet en fin de période (`at_period_end`)**, sans frais ni remboursement immédiat, et qu'un bandeau « changement prévu le … » s'affiche.
  - Re-sélectionner le plan actuel → vérifier que le downgrade planifié est **annulé proprement**.
- [ ] **T09.4 — Achat de Top-Up & Ordre de Consommation** :
  - Tester quantité `< 10` (refusé) puis achat de `10 € / $10` (vérifier 3DS).
  - Vérifier validité **12 mois** affichée et que les crédits Top-up ne sont consommés qu'une fois une enveloppe du plan atteinte (et par date d'expiration la plus proche d'abord).
- [ ] **T09.5 — Gestion Carte Bancaire, TVA & Factures (`#billing`)** :
  - Ouvrir le **Portail Client Stripe** : changer la carte bancaire par défaut, revenir sur `#billing` → vérifier la nouvelle carte affichée.
  - Saisir un numéro de **TVA intracommunautaire (VIES)** → vérifier validation.
  - Télécharger/consulter les **factures** (jusqu'à 12 affichées) : vérifier exactitude devise, TVA, nom/adresse.
- [ ] **T09.6 — Annulation, Reprise & Échec de Paiement** :
  - Cliquer **Arrêter l'abonnement** → vérifie arrêt en fin de période (`period_end`), puis cliquer **Reprendre** → annule la résiliation.
  - Simuler un **échec de paiement** (carte Stripe test en échec) : vérifier pause immédiate des appels IA (`payment_blocked`), maintien des fonctions équipe pendant la grâce de 48h, puis retour Free.

### 9.2 Espaces Équipe (Team / Team Max & `/console`)
- [ ] **T09.7 — Création, Sièges & Invitations (`/account#members`, `/invitations/accept`)** :
  - Créer un espace Équipe (2–999 sièges), inviter `Compte B` par lien → accepter sur `/invitations/accept` (vérifier que le token disparaît de l'URL).
  - Tenter de réduire le nombre de sièges sous le nombre de membres + invitations en attente → doit refuser (`422 seats_below_members`).
- [ ] **T09.8 — Sécurité, Plafonds & Isolation Équipe (`#tsecurity`, `#members`)** :
  - Définir un **plafond extra** par membre (vérifier défaut `$0` extra) et activer l'obligation **MFA d'équipe** (vérifier période de grâce puis blocage `403 mfa_required_by_workspace`).
  - Ouvrir l'espace Équipe dans l'app locale : vérifier l'ouverture de son processus DSH isolé (`3300–3399`), l'isolation mémoire stricte (`[KYBERNOS MEMORY OFF]` — aucune mémoire personnelle ne fuit), et la **Console Équipe embarquée** (`/console`) dans le bon thème DSH.

---

## Phase 10 — Cloud GPU, Clés API, Assets, Données RGPD & Support

- [ ] **T10.1 — Cloud GPU (Réservé Max / Team Max)** :
  - Sur plan **Free / Plus / Pro** : vérifier que Cloud GPU est clairement verrouillé/non accessible (fail-closed).
  - Sur plan **Max / Team Max** (avec plugin Pro `kybernos-gpu` installé) :
    - Ouvrir **Paramètres › Cloud GPU**, ajouter une clé **Modal** (`ak-…:as-…`) et/ou **Vast.ai** → vérifier scellement dans le **Vault** (jamais en clair).
    - Tester les 5 outils GPU via chat + la **pilule GPU** sous le composer : génération **Image** (`sdxl-turbo` / `flux-dev`), **Vidéo** (`wan-2.1` / `ltx-video`), **Audio** (`chatterbox-tts` / `ace-step`), **LLM** (`qwen2.5-14b`).
    - Tester le mode **`100 % privé`** : vérifier que Vast.ai se restreint aux datacenters vérifiés (`datacenterOnly`).
    - *Si la branche serveur **GPU Kybernos managé** est déployée* : tester le flux direct-to-gateway (`/v1/gpu/jobs`), les avis de réveil `⏳` lors du cold start (1–3 min), la file d'attente `202` + annulation, les tarifs à la seconde (T4 à H200) et le débit en crédits.
- [ ] **T10.2 — Clés API Personnelles (`/account#keys`)** :
  - Créer une clé `kyk_…` (vérifier affichage unique), la tester sur `/v1/models` et `/v1/chat/completions`, vérifier la règle d'expiration `≤ 365j` pour le scope `tasks`, puis révoquer la clé et vérifier rejet immédiat.
- [ ] **T10.3 — Assets (`/account#phone`, `#email`, `#wallet`)** :
  - Ouvrir les 3 sections du groupe **Assets** : vérifier l'affichage des numéros Telnyx, adresses `@kaby.app` (limite 20 e-mails/jour par défaut, file d'approbation sortante) et statut Wallet ; noter si masqué ou actif selon le plan/drapeau serveur.
- [ ] **T10.4 — Support (`/account#support`)** :
  - Créer un ticket avec pièce jointe, tester l'octroi puis la révocation de l'**accès lecture seule temporaire au support**.
- [ ] **T10.5 — Données RGPD & Suppression de Compte (`/account#data`)** :
  - Lancer un **export complet** (`kybernos-export/1`, limite 1/h) : vérifier étape de ré-authentification + MFA et validité du JSON téléchargé.
  - Tester la **suppression de compte** sur un compte de test jetable : vérifier exigence de la phrase exacte `DELETE MY ACCOUNT`, puis vérifier les 3 garde-fous `409` (abonnement payant actif, seul propriétaire d'une équipe multi-membres, dernier owner plateforme) avant suppression réussie.
- [ ] **T10.6 — Console Admin (`/admin`, si compte Owner)** :
  - Vérifier l'exigence MFA obligatoire, la palette de saut rapide (`⌘K`), et le fonctionnement sans erreur des **20 onglets** (Dashboard, Workflows, Usage, Security, Users, Support, Providers, Models, Skills, Plans, System, Privacy, Sub-processors, Audit, Containment, Settings, Subscriptions, Referral, Waitlist, Retained records) + responsive burger sous `1000px`.

---

## Phase 11 — Créations Partageables, Automations, Agent Teams & Outils Métiers

### 11.1 Créations, Éditeurs & 5 Mécanismes de Partage
- [ ] **T11.1 — Génération & Rendu de chaque type de Création** :
  - **HTML / MiniApp** : tester les 4 modes d'affichage (inline, panneau latéral, popup, plein écran) + rejouabilité.
  - **Dashboards (`kybernos-dashboards`)** : créer via chat un tableau de bord avec KPI, graphique, tableau, kanban, calendrier, carrousel, historique (20 révisions).
  - **Apps / Tables SQLite (`kybernos-db`)** : créer une base, tester vues Tableau / Kanban / Cartes / Calendrier / Carte, tiroir lecture seule « Demander à Kaby », protection des champs `secret`/`sensitive`.
  - **Documents (`kybernos-documents`)** : glisser-déposer un fichier (`≤ 20 Mo`), favoris, corbeille, arborescence.
  - **Éditeurs Office légers (`kybernos-office`)** : ouvrir et modifier `.xlsx` (IronCalc), `.docx`, `.md` (Tiptap), `.pdf` (annotations), `.deck.html` (mode présentateur + plein écran + impression) ; vérifier détection de conflit (`409`) et Annuler par snapshot.
  - **Maquettes (`kybernos-maquettes`)** : édition visuelle clic-pour-modifier sur HTML local, insertion d'un bloc parmi les 15, upload d'image, Annuler/Réinitialiser.
  - **Autres créateurs** : `kybernos-webapp-creator` (démarrer/arrêter app locale port `4400–4499`, logs), `kybernos-motion` (export MP4/HTML), `kybernos-modeleur` (2D/3D + annotations relues par l'agent), `kybernos-slides` (si activé), `kybernos-miniapps` (bouton **App ⤓** sur macOS arm64), `dsh-db-viewer`, `dsh-media-player`.
- [ ] **T11.2 — Partage Public `<slug>.kaby.app` (`Publier…`)** :
  - Publier une création HTML avec assets locaux : choisir le slug (3–32 car., tester slug réservé), vérifier l'aperçu du nombre/poids de fichiers et l'exclusion des fichiers sensibles (`.env`).
  - Cliquer **Copy link** et **Open page** en navigation privée (sans être connecté) : vérifier affichage complet, responsive, et **mode Clair/Sombre** de la page publiée.
  - Modifier la création localement → cliquer **Mettre à jour (Update)** → vérifier la mise à jour publique.
  - Cliquer **Retirer (Take down)** → vérifier que l'URL publique est immédiatement révoquée tout en conservant le fichier local.
- [ ] **T11.3 — Partage par Snapshot Chiffré (Dashboard & Journal de Chat)** :
  - **Dashboard Snapshot** (`dashboard_share`) : tester export hors-ligne `.html` + lien publié `/s/{id}` **protégé par mot de passe** (chiffrement client AES-256-GCM). Ouvrir en navigation privée : tester mauvais mot de passe (refus) puis bon mot de passe (déchiffrement), vérifier bascule automatique **Light/Dark** selon l'OS (`prefers-color-scheme`) et absence de fuite des champs secrets. Tester **Révocation**.
  - **Journal de Chat** : tester les cases de confidentialité (masquer prompts/noms/ordinateurs par défaut, activer sceaux **Ed25519** vérifiables), exporter en `.html` et publier par lien, tester Dark/Light auto et révocation.
- [ ] **T11.4 — Partage Communauté** : soumettre un skill/automation/équipe et vérifier l'écran de statut de modération (`clean / doubtful / refused`).

### 11.2 Automations & AI Agent Teams
- [ ] **T11.5 — Automations (Sidebar › Automations)** :
  - Parcourir les **3 vues** (*Cartes*, *Colonnes*, *Calendrier*) et la galerie **Découvrir**.
  - Créer une automation (via chat ou canvas visuel déplaçable — tester les styles), vérifier le passage obligatoire par la **Porte de Certification** (essai + approbation avant activation réelle).
  - Exécuter l'automation, inspecter l'**Historique & Journal**, tester pause/reprise/suppression et les **Automations d'équipe**.
- [ ] **T11.6 — AI Agent Teams & Workers** :
  - Ouvrir **Équipes d'agents IA** : vérifier la carte par défaut **Kaby** (non supprimable) et ses instructions personnalisées.
  - Créer une nouvelle équipe multi-agents : configurer **Membres & Modèles** (modèle différent par membre, portrait généré, voix, instructions versionnées), consulter **Workflow**, **Score de qualité**, **Skills**, **Automations** et **Widget**.
  - Lancer une tâche complexe sur l'équipe : vérifier les onglets **Kybernos Crew** et **Runs**, l'onglet droit **Résumé**, et la messagerie inter-sessions (`kybernos-session-msg`).
  - Tester **Paramètres › Workers** (`kybernos-workers`) : détection des agents externes installés (Claude Code, Codex, Gemini CLI, OpenCode, Qwen Code, Hermes, ZCode), quotas et délégation.
- [ ] **T11.7 — Connecteurs, Front Desk, Appels & Vault** :
  - **Connecteurs** (*Découvrir / Les vôtres / Serveurs MCP*) : connecter 1 app OAuth (ex. Gmail/Calendar), ajouter 1 serveur MCP (stdio ou HTTP) ou spec OpenAPI 3, vérifier la **carte d'approbation** avant toute écriture/envoi.
  - **Appels (`kybernos-call`)** : vérifier *Paramètres › Appels Audio & Vidéo* (*Health* + installation venv en 1 clic), lancer un appel vocal/vidéo depuis un chat (*By stages* LiveKit), et tester le **Meeting assistant** (note de réunion classée dans `Documents › Meetings`).
  - **Front Desk (`kybernos-front-desk`)** : configurer une fiche boutique dans *Atelier*, publier avec approbation, envoyer un message visiteur et traiter la demande dans *Inbox*.
  - **Vault (`kybernos-vault`, si activé)** : sceller un identifiant/carte, vérifier kit de récupération et journal d'activité.

---

## Phase 12 — Audit `kaby.app` & Maquettes : Reproduction dans l'App Web / Locale

### 12.1 Audit du Site `kaby.app` & des Maquettes
- [ ] **T12.1 — Site `https://kaby.app`** :
  - Vérifier le header sticky (5 ancres `#what`, `#how`, `#control`, `#plans`, `#faq`), le toggle **Light/Dark**, le CTA `Get started` (ou `Download APK`), le badge désactivé `App Store / Google Play · Coming soon`.
  - Vérifier les **6 cartes** (*Answer the phone [Coming soon], Answer your e-mails [Available now], Text your clients [Coming soon], Keep your clients in order [Coming soon], Run your calendar [Available now], Keep a routine [Available now]*), la section *Control* et la FAQ.
  - Comparer `PlansTable` avec `kybernos.app/pricing` (écart **V2** : USD uniquement, Annuel par défaut, pas de mention TVA).
- [ ] **T12.2 — Téléphone Interactif de `kaby.app` (4 onglets + 8 scènes)** :
  - Cliquer et manipuler les **4 onglets** :
    1. `Chat` (scénario devis salle de bain Mme Martin `$2,400` + boutons `Refuse` / `Send`)
    2. `Clients` (recherche `#q`, filtres `All / New / Quoted / Booked / Paid`, dépliage timelines)
    3. `Inbox` (3 notifications + **3 interrupteurs** : Calls/messages, Payments, Quiet hours)
    4. `Pay` (**slider glisser-pour-envoyer** `$120` → `Paid · $120` au doigt, à la souris et au clavier)
  - Cliquer sur les **8 puces de scènes** et observer le déroulé complet (`flight`, `call`, `invoice`, `tap`, `leads`, `voice`, `avatar`, `site`).
  - Vérifier aussi les **12 planches maquettes** `kaby-app/design/*.dc.html` (`Main`, `Existing`, `Terms`, `Chat`, `LowCredit`, `Plans`, `Account`, `Approval`, `Rich` [carrousel plombiers + créneaux + formulaire inline], `Accounts`, `ChatTeam`, `TopUp`).

### 12.2 Matrice de Reproduction : « Promesse `kaby.app` vs Réalité App Web/Locale »
Le testeur doit tenter de **reproduire dans la vraie application** (en Mode Kaby et/ou Cowork, en local puis sur Cloud Computer) chacune des 8 scènes de `kaby.app`, et noter le verdict (**Reproductible / Partiel / Non disponible**) ainsi que la simplicité pour un non-dev :

| # | Scène Showcase (`kaby.app`) | Prompt / Parcours à reproduire dans la vraie App | Résultat Attendu (selon le code) & Écart à Consigner | Verdict |
|---|---|---|---|---|
| **R1** | **E-mails, devis & agenda** (*Chat / Answer your e-mails / Run your calendar*) | Connecter Gmail + Google Calendar → demander : *« Lis mes derniers e-mails, prépare une réponse avec devis et propose 2 créneaux libres jeudi dans mon agenda, demande-moi avant d'envoyer. »* | **Reproductible aujourd'hui** via Connecteurs OAuth + carte d'approbation (`Allow / Refuse`) avant envoi e-mail et modification calendrier. Vérifier fluidité et clarté de l'aperçu avant envoi. | [ ] OK / [ ] KO |
| **R2** | **Slider des vols & choix interactif** (`flight` + `Rich.dc.html` carrousel) | Demander : *« Trouve-moi des vols Paris-Londres demain et affiche-les sous forme de slider/carrousel comparatif interactif où je peux choisir mon vol et filtrer par prix/horaire. »* | **Partiel / Adaptable** : Kaby peut chercher via Web Search/MCP et générer une **Création HTML / MiniApp interactive** (avec vrai slider + sélection) ou des **cartes `kybernos-carte`** ; en revanche, le **paiement automatique par « Kaby card •• 4242 »** et la carte d'embarquement native ne sont pas câblés (sauf Vault carte/outil tiers). Vérifier si Kaby propose spontanément un rendu visuel ergonomique. | [ ] OK / [ ] Partiel / [ ] KO |
| **R3** | **Réponse au téléphone & appel sortant** (`Answer the phone` / `call`) | Tenter : (a) configurer un numéro de téléphone pour que Kaby décroche et prenne un message ; (b) demander : *« Appelle [numéro test] et prends rendez-vous lundi à 10h. »* | **Non disponible en local / Serveur derrière drapeaux** : `kaby.app` marque *Answer the phone* en `Coming soon`, `front-desk` n'a pas encore la voix/téléphone. Si l'asset `#phone` (Telnyx) est activé sur le serveur de recette, tester appel entrant/sortant, transcription et prise de RDV Google Calendar ; sinon, vérifier que Kaby **refuse honnêtement sans halluciner** qu'il a passé l'appel. | [ ] OK / [ ] Partiel / [ ] KO |
| **R4** | **Envoi de facture + lien de paiement** (`invoice` + onglet `Pay`) | Demander : *« Prépare une facture de 340 € pour Mme Gallieni avec un lien de paiement et demande mon accord avant d'envoyer. »* | **Reproductible si connecteur Stripe/facturation branché** (sinon génération PDF/HTML + envoi e-mail avec approbation). Vérifier la qualité du PDF/HTML généré et l'absence d'envoi sans accord. | [ ] OK / [ ] Partiel / [ ] KO |
| **R5** | **Encaissement carte NFC Tap-to-Pay** (`tap`) | Demander : *« Encaisse 12 € par carte sans contact sur ce téléphone. »* | **Non disponible** (nécessite SDK Tap-to-Pay natif iOS/Android). Vérifier que l'app informe proprement de l'indisponibilité au lieu d'échouer silencieusement. | [ ] N/A / [ ] KO |
| **R6** | **Prospection téléphonique 20 prospects** (`leads`) | Demander : *« Trouve 20 restaurants dans ma ville et propose-leur un entretien chaudière. »* | **Partiel** : la **recherche & constitution de liste CRM** (Table `kybernos-db` + brouillons e-mail) est reproductible ; l'appel téléphonique automatisé en masse (grille 20 appels simultanés) n'est pas disponible. Vérifier qualité du tableau CRM généré. | [ ] OK / [ ] Partiel / [ ] KO |
| **R7** | **Appel vocal & Appel vidéo Avatar en direct** (`voice` & `avatar`) | Cliquer sur le bouton **Appel** (audio puis vidéo) dans l'en-tête du chat et demander à voix haute de déplacer un RDV et résumer les actions. | **Partiel** : le mode **By stages** (LiveKit + Whisper + TTS + LiveAvatar) fonctionne localement après setup Python ; le mode **Full agent** (Cartesia + FlashHead) attend le déploiement de `/v1/calls/agent-sessions`. Tester la latence, la coupure micro, le raccrochage et le résumé post-appel. | [ ] OK / [ ] Partiel / [ ] KO |
| **R8** | **Site vitrine + Boutique + Widget Chat/Appel** (`site`) | Demander : *« Crée un site vitrine avec boutique pour mon activité de plomberie, publie-le, et active un widget de chat visiteur. »* | **Largement reproductible** via Création HTML / `kybernos-maquettes` / `kybernos-webapp-creator` + publication **`<slug>.kaby.app`** (`site_publish`) + widget **`kybernos-front-desk`** (chat texte + prise de RDV/message ; **hors bouton d'appel vocal** non implémenté sur Front Desk). | [ ] OK / [ ] Partiel / [ ] KO |

---

## 13. Modèle de Fiche d'Anomalie & Synthèse de Go / No-Go

Pour chaque anomalie trouvée pendant la recette, consigner une fiche :

```markdown
- **ID** : BUG-XXX (lié au cas de test TXX.X)
- **Sévérité** : P0 (Bloquant / Perte de données / Sécurité / Paiement) | P1 (Majeur / Parcours cassé / Écart promesse) | P2 (Mineur / UX / Responsive / Traduction) | P3 (Cosmétique)
- **Surface & Environnement** : [Site / Blog / Help / kaby.app / App Locale / Cloud Computer / Mobile] + OS + Navigateur + Viewport (Desktop/Mobile) + Thème (Light/Dark) + Langue
- **Étapes de reproduction** : 1… 2… 3…
- **Résultat constaté** vs **Résultat attendu**
- **Preuves** : Capture plein écran / vidéo / erreur console ou HTTP
- **Compréhension Non-Dev** : (1 à 5) + commentaire ergonomique
```

### Critères de Validation Finale (Go / No-Go)
- **0 anomalie P0** (sécurité, fuite mémoire/secrets, paiement/prorata, perte de données Cloud/Local, crash démarrage DSH).
- **Cohérence commerciale validée** : devises (`€` vs `$`), TVA, parrainage/Yopmail, domaine Blog, nommage `Kaby` vs `Kyby` et budgets vs crédits.
- **Parité Local ↔ Cloud Computer** validée (réveil à la demande + 24/7 Always-On).
- **Écarts `kaby.app` clarifiés** : chaque scène non encore livrée doit être étiquetée honnêtement (`Coming soon` / aperçu) et ne pas piéger l'utilisateur dans l'app réelle.
