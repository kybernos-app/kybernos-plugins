# Du CRM à l'Agentic Workspace prêt pour MCP : brainstorm (2026-12-03)

Statut : **brainstorm, rien n'est construit, aucun code touché.** Écrit pour Miled, qui tranche. Interne : ce dépôt est public, ne pas committer tel quel (règle 6 d'`AGENTS.md` : docs neufs en anglais).
Taille des lots : **S** = une page ou un outil côté CRM ; **M** = + une route ou plusieurs outils ; **L** = + table serveur (migration, export et effacement RGPD, rétention, audit, ADR) ; **XL** = + nouveau fournisseur, code natif ou validation externe (Apple, juriste). Tailles relatives, pas des délais.

## 0. Proposition v2 : Kaby et son ordinateur cloud au centre

Demande de Miled (3 déc.) : le cœur de cible de l'Agentic Workspace est **Kaby avec son ordinateur cloud**. Cette section **remplace l'ordre des lots du § 5** et tranche D1, D3 et D10 (à confirmer).

**Correction de mon premier jet.** J'avais manqué `packages/front-desk` (« Accueil client ») et son pendant DSH `packages/kybernos-front-desk` : un service public pour une boutique (page de chat, bulle pour un site, Telegram, pont voix), avec une fiche validée par le propriétaire, un menu d'actions fermé (`leave_message`, `request_callback`, `list_slots`, `book_appointment`, `order_status`…), des plafonds de dépense par jour et par visiteur codés en dur, un interrupteur d'arrêt, des **niveaux d'identité** (1 anonyme, dont un numéro affiché, 2 le canal authentifie, 3 code à usage unique) et un « pare-feu » : un numéro de téléphone n'est jamais une identité, et ce qui engage l'entreprise attend toujours l'accord du propriétaire. C'est déjà ma recommandation D4, et la moitié du lot widget. Ce qui manque : une **adresse publique** (il tourne « sur cet ordinateur », sans tunnel il n'est joignable que de là) et le **lien avec le CRM** (son inbox est séparée).

**L'idée en une phrase.** Kaby habite son ordinateur cloud : CRM, accueil client, documents, projets, tout son état dans `/data`. Le serveur n'est que la **porte 24 h sur 24** (numéro, e-mail, adresse publique, paiement, approbations, budget) et ne garde **aucune donnée CRM**.

```
 visiteur / client ──▶ widget · e-mail · téléphone · Telegram
                            │
   SERVEUR = les portes (fines, toujours là)          ◀── MCP : Claude, ChatGPT…
   file d'évènements · relais public · paiement · approbations · budget
                            │  réveille et remet (environ 2 s, sinon file 24 h)
                            ▼
   ORDINATEUR CLOUD DE KABY (dort quand il n'y a rien à faire)
   Kaby · CRM · Accueil client · base de connaissances · projets
                            ▲
   Toi, sur téléphone (app) ou web ── cartes d'approbation
```

**Pourquoi ça colle à ce qui existe** : ADR 0071 (la mini-app vit sur l'ordinateur cloud, aucun secret dedans, le serveur garde opérateurs, évènements et approbations) ; ADR 0052 § 14 (un webhook réveille l'ordinateur : reprise en 1,5 s mesurée, sinon file de 24 h) ; ADR 0062 (`kaby_do` / `kaby_ask` atteignent la même Kaby, de jour comme de nuit).

**Ce que ça résout**
- **D1 = A** : le CRM reste sur son ordinateur (pas un CRM serveur, l'ADR 0071 § 6 tient).
- **D10** : le téléphone seul marche, puisque l'ordinateur est dans le cloud et que le téléphone n'est qu'un écran + les cartes d'approbation.
- **MCP** : les assistants externes passent par `kaby_do` / `kaby_ask` ; **aucun outil serveur typé n'est nécessaire au début** (niveau 3 de § 3 repoussé).

**Ce que ça coûte** (dollars facturés, tarifs par défaut du runbook `computers-cloud-budget.md` du 30 nov., calculés, pas observés sur une facture) : un ordinateur qui dort coûte 2,20 par mois, 0,037 par heure éveillée. Le budget Cloud de Plus (3,00) paie environ 22 h éveillées par mois, celui de Pro (6,00) environ 103 h. Toujours allumé : 28,70 par mois, à part, et ce runbook propose justement de ne plus le vendre. Une petite activité (quelques réveils par jour) tient dans Pro, serré dans Plus.

**Les limites, dites franchement**
1. **Un ordinateur qui dort ne répond pas à un appel en direct.** La voix doit être tenue par quelque chose d'éveillé : le serveur ou LiveKit, alimenté par une **copie publiée de la fiche** (faits validés seulement) que l'ordinateur pousse. Il existe aujourd'hui **trois chemins voix** (pont Telnyx Media Streams du serveur, LiveKit SIP + worker `kybernos-call`, pont voix de `front-desk`) : il faut en choisir un (D11).
2. **Réveil sur évènement** : prévu dans l'ADR 0071 § 5.2 (4), **pas dans le code** (je n'ai trouvé aucun réveil dans `assets/service.ts`). Taille M côté serveur.
3. **Adresse publique** : le relais serveur `https://<nom>.kaby.app/…` qui réveille l'ordinateur et transmet, sur le modèle des hooks (`/v1/hooks/{id}`), avec mode « message » (stocké, répondu plus tard) quand l'ordinateur dort ou que le budget est épuisé. Taille L. Alternatives : un tunnel (nouveau sous-traitant, nouveau secret) ou ouvrir l'origine de l'ordinateur (casse l'isolation de la Gate) : non.
4. **Le réveil coûte aussi** : un site bavard garde l'ordinateur éveillé ; plafonds de `front-desk` à garder, plus un plafond de réveils par jour.
5. **Pas vérifié** : les ordinateurs cloud ne sont ouverts qu'au propriétaire en production (notes du 28 nov.) ; que le CRM et `front-desk` tournent dans l'image cloud n'a pas été essayé ici.

**Lots v2, dans l'ordre**
1. **« Une journée de Kaby » (M)**, la tranche la plus fine de bout en bout : un e-mail arrive la nuit → le serveur le garde et réveille l'ordinateur → le CRM en fait un ticket et Kaby rédige → notification « action en attente » → tu approuves sur téléphone → le serveur envoie. À écrire : ticket (S), réveil sur évènement (M, serveur), passage mobile du CRM (S). Existe : évènements, carte d'approbation, envoi par le serveur. Ni widget ni paiement.
2. **Accueil client chez Kaby (L)** : `front-desk` sur son ordinateur, relais public et mode message, un message / rappel / rendez-vous devient contact + ticket dans le CRM. La **base de connaissances publique = les faits validés de la fiche** (pas de RAG), l'interne = fichiers de l'ordinateur.
3. **Voix (M)** : un seul chemin, nourri par la fiche publiée ; l'admin passe par la carte d'approbation ou un appel depuis l'app.
4. **Vendre (M à XL)** : produits & services dans le CRM → boutique `shoppoc` → lien / QR de paiement → panier en production → Tap to Pay.
5. **Piloter (S)** : projets + calendrier (Composio).
6. **Vault + vérificateur (L)**, quand un besoin réel le demande.
7. **Outils MCP serveur typés** : seulement si un assistant doit lire le CRM alors que l'ordinateur ne peut pas être réveillé. Pas attendu.

**Nouvelles décisions** : **D11** quel chemin voix garder ; **D12** l'offre pour l'ordinateur de Kaby (quels forfaits, budget Cloud de Plus et Pro, toujours-allumé vendu ou non) et l'**ouverture des ordinateurs cloud aux clients** ; **D13** l'adresse publique : relais serveur (recommandé), tunnel ou autre.

## 1. Ce qu'est « l'app CRM actuelle »

- Une **mini-app** : `demo/kybernos-crm/index.html` (une page de 97 Ko, sans framework) + `packages/kybernos-plugin/crm-store.mjs`, servie par DSH sous `/kybernos/crm/*`.
- **Données** : un fichier JSON local, `~/.dsh/kybernos/crm-data.json`. Trois entités (`companies`, `contacts`, `activities` de type call/sms/email/task/note), quatre étapes (Lead, Qualified, Proposal, Customer). Une seule personne, un seul poste. Le jeu de départ est fictif.
- **Écrans** : tableau de bord, contacts, entreprises, activités, boîte d'entrée.
- **Outils Kaby** : `crm_list_contacts`, `crm_list_companies`, `crm_upsert_contact`, `crm_add_activity`, plus `kaby_assets_*` (adresses et lignes, évènements, envoi d'e-mail, appel).
- **Lien serveur** : la page lit les `asset_events` du serveur (appels, SMS, e-mails reçus sur le numéro Telnyx et l'adresse `@kaby.app`) et crée les contacts des numéros inconnus. Commits `16a510c0` à `e3f5a60c` (1er et 2 décembre), dans `dev` du dépôt plugins.

Côté serveur, déjà en place et réutilisable : ADR 0071 (assets, évènements durables 24 h sur 24, **frontière Core / mini-app**, approbations « ask me first »), ADR 0072 et `voice-realtime.ts` (appel entrant relié à Kaby en voix temps réel), MCP Kaby ADR 0062 (OAuth, trois portées `kaby.read|run|ask`, une douzaine d'outils fixes, jamais « approuver »), pages `<nom>.kaby.app` (ADR 0067, statiques, proposées puis approuvées par la personne), boutique d'essai `shoppoc` (produits, stock, panier, Stripe Connect Standard, frais de plateforme 1 %, clé de test seulement), apps connectées Composio (ADR 0008, dont les agendas), porte Telegram (identité de canal liée au compte), embeddings `/v1/embeddings` (recherche exacte, pas de pgvector).

**Ce qui n'existe pas** : tickets, catalogue produits et services, base de connaissances, projets, widget public, paiement en personne, vault de secrets.

## 2. Le principe qui décide de tout (ADR 0071)

> Le serveur garde ce qui doit marcher **sans l'ordinateur allumé**, être **public**, **toucher à l'argent** ou **détenir un secret**. La mini-app garde l'interface et les tables de la relation client.

Conséquence : le widget, le panier et le téléphone tombent côté serveur ; contacts, tickets, projets et leur écran restent dans la mini-app, reliés par des identifiants. L'ADR 0071 § 6 dit noir sur blanc « pas un CRM côté serveur » : ne pas le contredire sans le décider (D1).

## 3. Architecture MCP proposée

Trois niveaux, du moins cher au plus cher :

| Niveau | Ce que c'est | Prix |
|---|---|---|
| **1. Outils du CRM** | Les `crm_*` deviennent un contrat stable : schémas typés, annotations lecture / écriture / destructif, texte venu de l'extérieur marqué `DATA_NOTICE` (ADR 0071 § 3.3), identifiants stables, jeu fictif séparé en « mode démo ». Servent Kaby dans DSH et sur l'ordinateur. | **S**, aucun changement serveur |
| **2. Assistants externes** (Claude, ChatGPT, etc.) | Déjà possible : `kaby_do` / `kaby_ask` du MCP Kaby demandent à Kaby d'agir. Limite : l'ordinateur doit tourner. | **0** |
| **3. Outils serveur typés** | Pour ce que le serveur détient (évènements, commandes, catalogue publié) : nouvelles portées (`kaby.crm.read`, `kaby.crm.write`), outils fixes ajoutés à `mcp-kaby`. Les écritures vers l'extérieur créent une carte d'approbation ; jamais `approve`, jamais payer. | **L** : amender l'ADR 0062 (liste d'outils « fixe »), portées, tests de confinement |

**Qui appelle quoi**

| Appelant | Droit |
|---|---|
| Kaby dans l'app (session ou jeton d'appareil) | Tous les outils ; tout ce qui sort (e-mail, SMS, appel, remboursement) passe par une approbation |
| Assistant externe (OAuth) | Portées `read` / `run` / `ask` de l'ADR 0062, rien d'autre |
| Ordinateur cloud | Jeton restreint, lecture des évènements et écriture dans la mini-app, **aucun secret** |
| **Visiteur du widget** | Aucun outil MCP. Un « agent visiteur » étroit : lire le catalogue et la base **publics**, créer un ticket ou un prospect, rien d'autre |
| **Appelant au téléphone** | Comme un visiteur, jusqu'à preuve contraire (§ 4) |

**Comment l'admin est reconnu : trois niveaux, le numéro de téléphone n'est jamais une preuve**

1. **Chat dans l'app, Telegram, WhatsApp** : déjà prouvé (session, ou identité de canal liée au compte, ADR 0053). Admin d'office.
2. **Widget sur un site** : toujours un visiteur, même si c'est Miled. L'admin passe par l'app.
3. **Téléphone** : l'identifiant de l'appelant se falsifie. Un numéro enregistré comme « admin » donne seulement un accueil par son nom. Toute action sensible (lire des données privées, écrire vers l'extérieur) demande une **carte d'approbation dans l'app** (déjà prévue : ADR 0071 § 5.4, ADR 0072 § 4). Variante plus forte et peu chère : l'admin appelle **depuis l'app** (session = preuve), ou lit un **code à usage unique** affiché dans l'app. **Pas de reconnaissance de la voix** : donnée biométrique (RGPD art. 9) et imitable par clonage.

## 3 bis. Un MCP dédié au CRM (demande de Miled, 2026-12-03)

Le MCP Kaby (`/v1/mcp/kaby`, ADR 0062) sert à **parler à Kaby**. Le nouveau est un **second MCP, pour lire et écrire dans le CRM**. Les deux restent séparés : un assistant connecté à Kaby ne voit pas le CRM, et l'inverse. Maquette : `audits/maquette-crm-agentic-v1.html`, écran « Connexions MCP » (adresse, outils activables un par un, assistants connectés, derniers appels).

| Option | Ce que c'est | Prix | Verdict |
|---|---|---|---|
| **A. Relais mince sur le serveur** | `https://api.kybernos.app/v1/mcp/crm` (adresse proposée). Même serveur d'autorisation OAuth que l'ADR 0062, **ressource et portées à part** (`crm.read`, `crm.write`). Le serveur vérifie le jeton, applique les limites, puis passe l'appel à la mini-app CRM de l'ordinateur de Kaby (même mécanique que `/v1/hooks/{id}` : il le réveille, environ 2 s, ou garde 24 h). Aucune donnée du CRM n'est stockée sur le serveur. | **M** | **Recommandée** : cohérente avec l'ADR 0071, peu de code neuf |
| **B. Serveur MCP sur l'ordinateur** | L'ordinateur expose lui-même le MCP au public. | M | **Non** : ouvre une entrée publique sur la machine qui garde les données ; contredit « zéro secret, aucune entrée » |
| **C. CRM côté serveur** | Les données vivent dans la base du serveur, le MCP les lit directement, ordinateur éteint compris. | **L à XL** | Seulement si D1 passe à B (amende l'ADR 0071 § 6) |

**Les onze outils de départ** (fixes, comme ceux de l'ADR 0062 ; les noms sont ceux des `crm_*` actuels, rendus stables)

| Genre | Outils |
|---|---|
| Lecture | `crm_list_contacts`, `crm_get_contact`, `crm_list_tickets`, `crm_list_products`, `crm_pipeline_summary` |
| Écriture | `crm_upsert_contact`, `crm_add_activity`, `crm_update_ticket`, `crm_upsert_product` |
| Brouillon | `crm_draft_reply` : prépare, n'envoie rien |
| Approbation | `crm_request_send` : crée la **carte d'approbation** (déjà dans l'ADR 0071) ; rien ne part sans le oui de la personne dans l'app |

**Jamais exposé** : approuver, payer, supprimer en masse, lire le coffre. Aucun outil ne reçoit un secret. Un texte venu d'un client (e-mail, message vocal, chat du site) est marqué comme **donnée, pas comme ordre** (`DATA_NOTICE`, ADR 0071 § 3.3) : un assistant qui lit un ticket piégé ne doit pas pouvoir faire plus que ses portées.

**Règles de confinement** (à tester, comme `test/kaby-access.test.ts` le fait pour Kaby) : jeton pour une seule ressource (un jeton Kaby ne marche pas ici) ; un outil désactivé par le propriétaire répond comme un outil inconnu ; une limite d'appels par assistant et par jour ; le journal garde **le nom de l'outil, l'assistant et l'heure, jamais les paramètres ni le résultat** ; déconnecter un assistant coupe son jeton tout de suite (la table des accords de l'ADR 0062 sert déjà).

**À dire clairement à l'écran de consentement** : l'assistant (Claude, ChatGPT…) lira des **données de clients de la personne** avec **son propre compte** chez son éditeur. Ce n'est pas un sous-traitant de Kybernos, mais la page de consentement et la politique de confidentialité doivent le dire.

**Quand l'ordinateur dort ou est en pause (budget)** : l'appel le réveille ; si le budget Cloud est épuisé, l'outil répond une phrase claire (« l'ordinateur de Kaby est en pause ») et ne fait rien. Ordinateur éteint pour de bon : même réponse. C'est la limite de l'option A (voir D1 et D10).

**Sur le papier** : un ADR court **0073 « MCP du CRM »** qui renvoie aux ADR 0062 (serveur d'autorisation) et 0071 (frontière), plutôt qu'amender l'ADR 0062 dont la liste d'outils est fixe par principe. Le numéro est à vérifier au moment d'écrire (d'autres branches prennent des numéros).

## 3 ter. Une première version à la création du compte, interface Kaby (demande de Miled, 2026-12-03)

**Idée** : à la création du compte, Kaby écrit vite une première version de « My Business », embarquée dans l'ordinateur cloud, puis la personnalise avec le contexte et les données de la personne. L'écran de départ est Kaby (thème Assistant) ; « My Business » est une entrée de menu.

**Réponse courte : oui, et c'est presque gratuit à embarquer.** La maquette (`audits/maquette-crm-agentic-v1.html`, `?space=new` pour le premier lancement, `?space=custom` pour l'espace personnalisé) montre le parcours.

### Ce qui rend l'embarquement simple

- L'image de l'ordinateur cloud contient Node 22, DSH et la suite Kybernos clonée à un tag de version (ADR 0052 § 9, installation une fois si `/data/.installed` est absent). **Un modèle de CRM livré dans la suite est donc dans l'image** : il apparaît au premier démarrage, en quelques secondes, **sans aucun appel à un modèle** (coût zéro). Le coût commence seulement quand Kaby personnalise.
- **À nommer** : à la création du compte, la plupart des gens n'ont pas encore d'ordinateur cloud (en production il est réservé au propriétaire aujourd'hui). Le premier lancement se fait donc dans l'app (DSH local ou cloud), avec le même modèle ; l'ordinateur cloud vient après.

### Ce qui existe déjà et qu'on réutilise (rien à inventer)

| Besoin | Existant | Écart |
|---|---|---|
| Interface de départ « Kaby » | thème `assistant` (préréglage `locked-simple`) du paquet `kybernos-theme`, plus des thèmes par métier | aucun |
| Premières questions, adaptation au métier | packs de domaine (`domains/<id>.json`, `GET /kybernos/domains`) et conversation de premier lancement | à étendre : poser les trois questions et brancher le CRM |
| Modèle livré avec la suite | passage `window.__KB_TEMPLATES__.add(id, { sample, kit })` (idempotent) | un modèle « My Business » à écrire |
| Entrée de menu | registre `window.__KB_MENU__.register(...)`, emplacement `main.kybernos-business` (8 lignes au plus ; masquer, ranger, renommer par la personne) | **une seule ligne** : pas d'en-tête de groupe |
| Base de connaissances | paquet `kybernos-knowledge` : BM25, citations, `knowledge_search`, faits de l'accueil à valider | l'afficher dans « My Business » |
| Personnaliser Kaby | `kybernos-kaby-customisation` : visage, voix, permissions | ne personnalise **pas** le métier : à ne pas confondre |

### Le parcours dessiné

1. **Modèle de départ** : livré avec l'ordinateur, vide et générique (écran Kaby de bienvenue, tableau de bord vide, calendrier vide, base vide, coffre vide).
2. **Trois questions** dans la conversation avec Kaby : l'activité, les canaux, ce que Kaby peut lire.
3. **Personnalisation par Kaby**, en cinq changements, **chacun annulable** (écran « Ma première version ») : renommer les étapes et les mots du CRM ; lire le site et préparer le catalogue ; ranger les documents en collections ; régler l'accueil client ; régler l'agenda. Trois garanties affichées : rien n'est envoyé sans accord, aucun secret n'est lu, rien n'est publié (le catalogue et les collections importés restent internes).

### Les trois écrans ajoutés

- **Calendrier** : Google Agenda relié **en lecture seule** (connecteur existant) ; les réservations du site arrivent « à confirmer » ; les créneaux libres se glissent dans le brouillon d'un client ; une invitation passe par une carte d'approbation. Aucune écriture dans l'agenda de la personne au premier lot.
- **Base de connaissances** : recherche avec sources citées, faits à valider avant que l'accueil client les dise, collections avec l'interrupteur « utilisable par l'accueil client » (privé par défaut). C'est `kybernos-knowledge` rendu visible, pas un nouveau moteur.
- **Coffre** : identifiants masqués (quatre derniers signes), état du dernier test, bouton Tester, Remplacer, et **la demande de Kaby** (« j'ai besoin de la clé de la lettre d'information ») à autoriser une fois. **Les secrets restent côté serveur** : l'ordinateur de Kaby ne les voit jamais, il demande au serveur d'agir (ADR 0071). Le serveur n'a pas ce coffre aujourd'hui : c'est un travail neuf.

### Écarts à connaître

- **Le CRM actuel (`crm-store.mjs`, magasin JSON) n'est pas `kybernos-db` (Tables).** Le modèle « My Business » doit choisir l'un des deux (D18).
- **Une ligne, pas un groupe** : dans DSH, « My Business » est une ligne de menu ; les sous-rubriques (Tickets, Clients, Catalogue, Projets, Calendrier, Base de connaissances, Coffre) sont la navigation propre de la page. La maquette les dessine dépliées pour qu'on les voie.
- **Réveil sur évènement** : un ordinateur qui dort ne voit pas un nouveau ticket ; il faut le réveiller depuis le serveur (déjà un point ouvert plus haut).
- **Thème Assistant dans la maquette** : dessiné avec les jetons du CRM actuel, pas avec les alias de DSH. À refaire avec les jetons de DSH à l'implémentation.

### Prix (ordre de grandeur)

| Morceau | Taille |
|---|---|
| Modèle « My Business » livré dans la suite + ligne de menu + entrée Kaby | **M** |
| Trois questions et personnalisation annulable (appelle des modèles, donc un budget) | **M** |
| Calendrier lecture seule + réservations « à confirmer » | **S à M** |
| Base de connaissances affichée dans la page | **S** (le moteur existe) |
| Coffre côté serveur avec vérificateur et demande de Kaby | **L** (travail serveur neuf, ADR 0071 § 6) |

## 4. Les onze features, une par une

Pour chacune : sens ici · réutilisable · manque · risque · **plus petit premier pas** (et ce que coûte la couche d'après).

### Tickets avec réponses IA
- **Sens** : un fil par demande client, quel que soit le canal (e-mail, SMS, appel, widget), avec un statut et un brouillon de réponse de Kaby.
- **Réutilisable** : `asset_events`, l'activité `unhandled` et les résumés « Kaby draft » déjà dans le CRM, la boîte d'entrée, `kaby_assets_send_email` (approbation obligatoire), la carte d'approbation.
- **Manque** : l'entité `ticket` (sujet, statut, canal, contact, fil d'activités) et un outil « brouillon de réponse ».
- **Risque** : injection de consignes dans un e-mail ou une transcription (réponse : `DATA_NOTICE`, aucun envoi sans approbation) ; données personnelles dans les brouillons.
- **Premier pas (S)** : ticket = activités regroupées + statut ouvert / en attente / résolu ; Kaby rédige, la personne approuve. **+ Envoi automatique par catégorie (M)** : seulement quand la réponse vient de la base publique avec sa source, jamais pour l'argent ni les données privées.

### Produits & services
- **Sens** : un catalogue unique (nom, type produit / service / réservation, prix, TVA, stock facultatif, public ou non) qui alimente devis, panier et tickets.
- **Réutilisable** : `Product` et le stock de `shoppoc`, les photos, la boutique `<nom>.kaby.app`.
- **Manque** : le catalogue dans la mini-app, et sa publication vers le serveur pour le panier. Une seule source, pas deux copies.
- **Risque** : prix incohérents entre CRM et boutique ; en Europe, TVA et mentions légales.
- **Premier pas (S)** : table `products` dans le CRM, vue liste, outil `crm_upsert_product`. **+ Publication vers la boutique (M)**, via l'outil existant de `shoppoc`.

### Documents / base de connaissances avec RAG
- **Sens** : des documents que Kaby lit pour répondre (au client comme à l'admin), avec la source citée.
- **Réutilisable** : `/v1/embeddings` (recherche exacte), les plugins `kybernos-knowledge` et `kybernos-memory` (en veille, « Experimental »), l'espace de fichiers de l'ordinateur.
- **Manque** : le drapeau **public / interne par document** (le widget ne doit voir que le public), le découpage, les citations, la réindexation, l'effacement.
- **Risque** : fuite d'un document interne par le widget ; coût des embeddings ; effacement RGPD des morceaux.
- **Premier pas (S)** : **pas de RAG**. Quelques dizaines de pages en Markdown, Kaby les lit avec recherche par mots. **+ RAG (L)** quand la base dépasse environ 50 pages, ou quand le visiteur doit recevoir une réponse sans passer par Kaby de l'ordinateur.

### Gestion de projet
- **Sens** : projets (client, échéance, statut) et tâches (titre, statut, échéance, responsable) liés à un contact, une affaire ou un ticket.
- **Réutilisable** : l'activité `task` du CRM, le plugin `kybernos-dashboards`, les modèles Tables.
- **Manque** : deux entités et un tableau kanban. Attention : le module serveur `tasks` est la file des tâches **de Kaby**, pas des tâches humaines.
- **Premier pas (S)** : `projects` + `tasks` dans le CRM, kanban, pas de Gantt. Ne rien construire de plus.

### Calendrier
- **Sens** : voir et créer des rendez-vous, proposer des créneaux dans un ticket ou au téléphone.
- **Réutilisable** : Composio (Google Agenda, Outlook), l'agenda « de la personne, connecté à Kaby » de l'étude boutique.
- **Manque** : rien de neuf côté serveur ; l'outil « créneaux libres » et l'affichage dans le CRM.
- **Premier pas (S)** : **pas d'agenda à nous** ; lecture et création via l'agenda connecté. **+ Agenda propre (XL)** : à ne pas faire.

### Site web
- **Sens** : le site que Kaby crée pour l'entreprise, avec catalogue et widget.
- **Réutilisable** : ADR 0067 (`propose_page`, `get_publication`, approbation, `<nom>.kaby.app`). Rien dans `check.ts` n'interdit une balise `<script>` vers notre origine : **à vérifier en réel** avant de promettre le widget dans une page Kaby.
- **Manque** : un modèle de page « entreprise » (catalogue, contact, widget).
- **Premier pas (S)** : un gabarit de page qui lit le catalogue publié. Rien de serveur.

### Panier
- **Sens** : le visiteur remplit un panier et paie sur la page Stripe.
- **Réutilisable** : `shoppoc` (panier côté navigateur, Checkout Stripe en charge directe sur le compte du commerçant, frais 1 %, boutique `/shop/<nom>`). **Aujourd'hui : clé de test seulement.**
- **Manque** : la mise en production (compte Stripe Connect du commerçant, TVA, remboursements, litiges, conditions de vente) et le rattachement de la commande au contact du CRM.
- **Risque** : argent réel ; Kybernos n'est pas commerçant (à faire confirmer par le juriste) ; règle « Stripe est un miroir » (ADR 0004).
- **Premier pas (M)** : commande payée → contact + activité + ticket « à expédier » dans le CRM, **en mode test**. **+ Production (XL)** : décisions Stripe et juridiques de D5, jamais sans ton go.

### Paiement NFC (SDK Stripe)
- **Sens** : le commerçant encaisse une carte en la posant sur son téléphone (**Tap to Pay**), sans lecteur.
- **Ce qui est vérifié** (docs Stripe) : Stripe liste la France pour Tap to Pay sur iPhone, cartes bancaires comprises ([Tap to Pay](https://docs.stripe.com/terminal/payments/setup-reader/tap-to-pay?platform=ios), [France](https://stripe.com/en-es/resources/more/tap-to-pay-in-france)) ; il faut demander un **entitlement Apple**, puis un entitlement de distribution ; iPhone XS ou plus récent. Le SDK React Native Stripe Terminal couvre iPhone et Android et demande React Native 0.83 ou plus ([guide de migration](https://docs.stripe.com/terminal/references/react-native-migration-guide)) : l'app mobile est en 0.88, sans aucune dépendance Stripe pour l'instant. Avec Connect, le jeton de connexion porte l'en-tête `Stripe-Account` du compte connecté, qui doit avoir la capacité `card_payments` ([Connect](https://docs.stripe.com/terminal/features/connect)).
- **Non vérifié** : la liste des pays pour Android, la durée d'obtention de l'entitlement Apple, les règles des stores pour un encaissement en personne, l'essai avec de vraies cartes en mode test.
- **Manque** : build natif (hors Expo Go), plugin de config, demande Apple, route serveur « jeton de connexion » + création du PaymentIntent côté serveur sur le compte connecté avec frais de plateforme, enregistrement de la commande.
- **Risque** : le plus haut de la liste (argent réel, validations externes, code natif).
- **Premier pas (S)** : **un lien ou un QR de paiement** (Checkout Stripe, déjà dans `shoppoc`) : le client paie avec son téléphone, zéro natif. **+ Tap to Pay (XL)** quand le panier est en production et que l'entitlement Apple est accordé.

### Widget d'appel et de chat (site Kaby ou site externe)
- **Correction (v2)** : le service `front-desk` existe déjà (voir § 0) ; ce qui suit est à lire comme « ce qu'il reste à faire autour de lui » : adresse publique, lien CRM, voix.
- **Sens** : une bulle sur le site : le visiteur écrit ou appelle ; tout atterrit dans le CRM (ticket, contact, transcription).
- **Réutilisable** : `shoppoc` sait déjà servir une page publique avec CORS limité à une origine ; la voix temps réel (ADR 0072) ; les évènements durables ; les doses de plafond de l'admission des appels.
- **Manque** : un module serveur public (clé de site, liste des origines autorisées **par site**, jeton de visiteur anonyme à courte durée, limites par visiteur et par site, **plafond de budget par jour**), un canal `chat` dans `asset_events` (aujourd'hui `call|sms|email|wallet` : migration), un avis de confidentialité dans la bulle. La règle CORS du serveur est « correspondance exacte dans une liste » : une origine par site est une extension à décider.
- **Risque** : des inconnus qui dépensent le budget du propriétaire ; injection par les visiteurs ; transcriptions de tiers (RGPD, DPA, registre des sous-traitants).
- **Premier pas (M)** : **un formulaire** (nom, question) qui crée un ticket ; Kaby répond par e-mail après approbation ; le numéro de téléphone affiché en lien `tel:` (l'appel est déjà servi par Kaby, ADR 0072). **+ Chat en direct (L)** avec la base publique. **+ Appel depuis le navigateur (XL)** : LiveKit, minutes de voix, sous-traitant à inscrire.

### Reconnaissance de l'admin au téléphone et au chat
Voir § 3. **Premier pas (S)** : le numéro de l'admin, déjà connu de la ligne, donne l'accueil par son nom ; toute suite passe par la carte d'approbation. **+ Appel depuis l'app (L)** pour que la session serve de preuve.

### Vault avec vérificateur (comme n8n)
- **Sens (mon hypothèse, D6)** : un coffre de secrets (clés d'API, mots de passe de services) que Kaby **utilise sans jamais les lire**, avec un **test de validité** : comme le bouton « Test » d'un identifiant n8n, un appel peu coûteux et authentifié (type `GET /me`) répond « valide », « expiré », « droits manquants ».
- **Réutilisable** : clés BYOK chiffrées (ADR 0025, anneau de clés ADR 0017), appels sortants durcis contre le SSRF (`egress.ts`), apps connectées Composio (qui gère déjà OAuth et clés pour des centaines d'apps), détecteur de secrets `secret-scan.ts`. **Règle ADR 0071 : aucun secret dans l'ordinateur cloud** : le coffre est côté serveur.
- **Manque** : un module (table chiffrée, catalogue de types avec leur « recette de test » écrite par le propriétaire, outil « utiliser l'identifiant X pour appeler Y » exécuté par le serveur), test à la création, à la demande et chaque jour, évènement de sécurité si un secret meurt.
- **Risque** : un coffre est la cible numéro un ; injection qui ferait utiliser un identifiant à mauvais escient.
- **Premier pas (S)** : **pas de coffre générique**. Composio pour les apps, BYOK pour les modèles. **+ Coffre pour le reste (L)** : seulement les types qu'un vrai besoin demande (SMTP, webhook, ERP).

## 5. Ordre des lots proposé (premier jet, **remplacé par le § 0**)

| Lot | Contenu | Taille | Pourquoi là |
|---|---|---|---|
| **0** | Contrat des outils CRM (niveau 1 de § 3), mode démo, entités vides `tickets`, `products`, `projects`, **passage mobile du CRM (§ 6)** | S | Tout le reste s'appuie dessus ; aucun risque |
| **1** | Tickets + brouillons de réponse (approbation) | S à M | Cœur de valeur ; réutilise e-mail, SMS, appels déjà reçus |
| **2** | Produits & services + base de connaissances sans RAG (public / interne) | S | Nourrit le widget, le panier et les réponses |
| **3** | Widget : formulaire, puis chat sur la base publique ; niveaux 1 et 2 de l'admin | M puis L | Première surface publique : plafonds avant tout |
| **4** | Téléphone : reconnaissance de l'appelant dans le CRM, appel → ticket, admin avec approbation | M | La voix existe (ADR 0072) ; ajouter le CRM |
| **5** | Panier et paiement en ligne en production | M puis XL | Argent réel : décisions Stripe et juridiques d'abord |
| **6** | NFC / Tap to Pay | XL | Dépend du lot 5 et d'Apple |
| **7** | Projets + calendrier (Composio) | S | Indépendant : peut se faire en parallèle |
| **8** | Vault + vérificateur | L | Indépendant : seulement quand un besoin réel le demande |

Niveau 3 de § 3 (outils serveur typés, portées CRM) : à placer **après le lot 3**, quand des données publiques vivent côté serveur et justifient d'ouvrir le MCP.

## 6. UX : mobile d'abord (demandé par Miled, 2026-12-03)

**Principe** : le téléphone est l'appareil principal du commerçant ou de l'artisan (le plan « Kaby au service d'un artisan » part de là ; Tap to Pay, les notifications et les visiteurs du widget sont surtout sur mobile). Chaque écran se dessine **d'abord à 375 px**, puis s'élargit pour l'ordinateur.

**État du CRM actuel** (relevé dans `index.html`) : la base est saine (balise viewport, menu latéral qui se replie sous 720 px, grilles qui passent en une colonne sous 920 px, actions de ligne visibles sans survol). Il reste : les listes Contacts et Entreprises sont des **tableaux** (défilement horizontal sur téléphone), pas de navigation en bas, des tailles de zones tactiles à vérifier, aucune vérification sur un vrai téléphone.

**Règles pour tous les lots**
1. Une colonne ; des **cartes** à la place des tableaux ; une action principale à portée du pouce.
2. **Navigation en bas, cinq entrées au plus** (Aujourd'hui, Tickets, Clients, Catalogue, Plus), comme l'application commerçant de l'étude boutique.
3. Zones tactiles : la règle de l'app (30 px sur ordinateur, **40 px sous le doigt**) ; rien qui dépende du survol.
4. Champs adaptés au clavier mobile (`tel`, `email`, `inputmode`), pas de saisie longue : Kaby remplit, la personne corrige.
5. **Approbations** (e-mail, SMS, appel, remboursement) : une carte plein écran, lisible d'un coup d'œil, deux boutons. C'est l'écran le plus important du téléphone.
6. Un bouton « Demander à Kaby » sur chaque écran (voix ou texte), comme dans l'étude boutique.
7. **Widget** : conçu pour mobile en premier (plein écran sous 480 px, zone sûre, clavier qui ne masque pas le champ, léger).
8. Test à 375 et 390 px **dans un navigateur réel**, puis sur un téléphone avant de dire « fini » (une page qui passe les tests jsdom peut être cassée à l'écran).

**Une limite à nommer** : le CRM est servi par l'ordinateur (`/kybernos/crm/*`). Sur un téléphone seul, la page n'existe que si l'ordinateur tourne (constat déjà fait dans le plan artisan). Une belle interface mobile ne change rien à cela : c'est D1 et D3.

**Prix** : un passage mobile du CRM actuel est **S** (deux tableaux en cartes, navigation du bas, tailles, test réel) et entre dans le lot 0. Ensuite, dessiner chaque écran mobile d'abord ne coûte presque rien ; le refaire après coûte **S par écran**.

### Le CRM dans l'app mobile, et le menu en bas (demande de Miled, 2026-12-03)

> **Mise à jour du même jour : la version à deux barres décrite dans les paragraphes qui suivent est remplacée par une seule barre et un tableau de bord (sous-section « Une seule barre », plus bas, D27 à D31).** Les mesures et décisions D22 à D26 restent l'historique.

Maquette : `audits/maquette-app-mobile-v1.html` (à servir depuis le dossier ; `?compare=1` montre les deux menus côte à côte). Elle part de la capture du tiroir actuel (Automations, Apps, **CRM**, Add app, Workspaces, compte) : **un appui sur « CRM » ouvre le CRM**, chargé dans un cadre (le fichier `maquette-crm-agentic-v1.html` en mode `embed=1`) ; son état survit à un retour au menu.

**Constat sur la capture** : le menu est un tiroir plein écran qu'on ouvre depuis le haut de l'écran, donc la zone la plus loin du pouce. La ligne CRM (une mini-app enregistrée) n'a ni la taille de texte ni la hauteur des autres lignes (texte plus petit, ligne plus haute, icône de l'autre famille).

**Décision de Miled (2026-12-03) : menu en bas, avec le burger pour les workspaces et les chats, deux barres, sans ressembler à l'app Claude, et des barres harmonisées.** La maquette (`?menu=bottom`) dessine **deux barres qui sont le même composant** : icône de 20 px au-dessus d'un texte de 11 px, 48 px de haut, entrée active en encre et en gras avec un petit repère coloré en haut. Niveau 1, le **dock** de l'app (fond gris, global, toujours à la même place) : **Chat · Automations · Creations · le nom de l'app** (« CRM »). Niveau 2, la barre d'onglets du CRM (fond blanc, propre à l'app), dessinée dans le cadre du CRM, au-dessus du dock. Il n'y a plus de barre en haut dans le CRM : **le burger est dans l'en-tête du CRM** et ouvre le tiroir de l'app (DSH, pas Claude : « New chat » noir en haut, puis Workspaces, Pinned, Recents), qui finit sur la carte du compte. La carte ouvre **le menu utilisateur d'aujourd'hui** (Founder · Usage limits, My subscription, Account, Referral, Light or dark, Theme, Language, **Settings**, Help, Send feedback, Sign out) : **Settings reste dans ce menu**, sans engrenage ni lien de plus. **Prix** : un composant de navigation et trois pages, **S à M** côté `kybernos-mobile` (le tiroir du téléphone y vit déjà, le burger `data-kb="mobile-menu"`), rien côté serveur ; estimation, le code de navigation n'a pas été lu. Le mode Kaby simple a une liste déclarative de ce qui se cache (`kaby-mode.mjs`) : le dock doit y être déclaré.

**Dans le CRM : deux barres, choix de Miled, et ce qu'elles coûtent.** Mesures à 390 × 800, sur le contenu du CRM : **existant 592 px** (barre du haut de l'app 52 + en-tête du CRM 56 + onglets du CRM 59 = 167 px de cadre) ; **proposé 606 px** (en-tête 56 + onglets 49 + dock 48 = 153 px). La barre qu'on ajoute est payée par celle qu'on retire : le « CRM » en haut de l'app doublait l'en-tête du CRM. **Ce qui reste différent, exprès** : le dock est global (gris, toujours là), la barre du CRM est contextuelle (blanche, propre à l'app, avec ses pastilles de comptage). **Ce qui a été rendu pareil** : les mesures, la typographie, le repère de l'entrée active, et **les jetons** : dans l'app, le CRM prend ceux de DSH (son bleu `#2563eb` devient le `#4176e6` de l'app, ses gris deviennent ceux de DSH). Sans cela, deux barres de même forme auraient encore deux palettes. **Une seule app** : la quatrième entrée du dock porte son nom (« CRM ») et ouvre directement l'app ; « Apps » n'apparaît qu'à partir de la deuxième (`?apps=2`, avec une app d'exemple « Boutique ») et ouvre la liste, **sans « Add app »** : l'ajout d'une app est géré par Kaby, dans le chat. Un effet à connaître : à l'arrivée de la deuxième app, l'entrée change de nom et le CRM passe un niveau plus bas.

| # | Décision | Ma recommandation |
|---|---|---|
| **D22** | ~~Barre ou feuille du bas~~ : **tranchée par Miled, barre en bas** | Deux barres plates, burger pour workspaces et chats |
| **D23** | ~~Une barre ou deux dans une mini-app~~ : tranchée « deux barres », **remplacée par D27** | (historique) Dock global 48 px + barre du CRM |
| **D24** | ~~Quelles entrées~~ : **tranchée par Miled** | Chat · Automations · le nom de l'app s'il n'y en a qu'une, « Apps » à partir de deux ; « Add app » caché (Kaby) ; Settings reste dans le menu utilisateur |
| **D25** | ~~Une quatrième entrée~~ : **tranchée par Miled, Creations** | Chat · Automations · Creations · nom de l'app (quatre, jamais cinq) |
| **D26** | ~~Le CRM prend-il les jetons de DSH ?~~ : **tranchée par Miled, oui : une première version au design de DSH, que la personne peut modifier** | Un seul jeu de jetons par personne, lu par l'app et passé au CRM (variables CSS) ; le CRM ouvert seul dans un navigateur garde les siens. **Choix dans une liste de thèmes et d'accents dont le contraste est vérifié, jamais une couleur libre** (une couleur libre rend le texte illisible) ; la ligne « Theme » du menu utilisateur existe déjà, Kaby pourra la changer par un outil MCP. **S** : un document de réglages et un CRM qui lit des variables |
| **D27** | ~~Une ou deux barres~~ : **tranchée par Miled, une seule** (remplace D23) | Le dock de l'app (58 px, icône + nom en petit) ; le CRM n'a plus que son en-tête (52 px). Cadre 110 px, contenu 649 px au lieu de 592 |
| **D28** | ~~Garder la page Kaby dans le CRM~~ : **tranchée par Miled, un tableau de bord à la place** (la page Kaby doublait le chat de l'app) | Tuile d'en-tête + onze tuiles ; Kaby se parle par l'entrée « Chat » du bas (le bouton Kaby de l'en-tête du CRM, qui la doublait, est retiré). Le chat d'amorçage d'un compte neuf reste dans le CRM (« Commencer ») |
| **D29** | ~~Icônes seules ou libellés ?~~ : **tranchée par Miled, libellés affichés**, sous les tuiles du tableau de bord et sous chaque icône de la barre du bas | Nom en petit (11 px dans la barre, 12 px sous les tuiles) ; l'entrée active reste dans une pastille. Réglage `?labels=0` gardé pour comparer |
| **D30** | ~~Fonctions retirées de la version épurée~~ : **tranchée par Miled : la recherche revient, derrière une petite icône** (la personne appuie d'abord sur l'icône, le champ n'est jamais là en permanence) | Faite dans la maquette : icône loupe dans l'en-tête de Tickets, Clients, Catalogue, Projets et Base ; un appui remplace l'en-tête par un champ et un retour ; la liste se filtre à la frappe, « Aucun résultat » sinon. **Le contenu d'une collection revient aussi** (feuille de détail). Restent retirés : kanban, liste d'outils MCP et derniers appels, créneaux libres (Kaby les remplace par une demande) |
| **D31** | ~~Qui compose le tableau de bord ?~~ **Tranchée par Miled, comme recommandé** : Une liste de tuiles déclarative (id, icône, source du nombre, ordre, visible) que le CRM lit et que Kaby modifie à la demande, annulable (page Changements) | Oui ; **S**, rien côté serveur. Plafond de tuiles visibles (par exemple 12) pour que la grille ne défile pas. **Et le DSH qui tient cette liste est celui de l'ordinateur cloud de Kaby lui-même** (précision de Miled, voir plus bas) |
| **D32** | ~~Taille de police du système~~ : **tranchée par Miled, comme recommandé** : la vraie app suit-elle la taille de police d'Android et d'iOS ? | Oui (accessibilité, et Miled l'utilise à 1,45) ; mise en page testée à 1,0, 1,45 et 2,0 ; les écrans à nombres fixes (tuiles, barre) se replient au lieu de déborder |
| **D33** | ~~Comment tester les changements faits par une IA~~ : **tranchée par Miled, comme recommandé** : modification directe de la base, ou par les vrais outils ? | **Par les vrais outils**, sur une copie jetable ; la base à la main seulement pour la graine et pour casser exprès. Journal et annulation d'abord (niveau 1), puis un vrai modèle (niveau 2), puis le MCP (niveau 3) |

**Mon avis, demandé par Miled : mieux que l'existant, à une condition.** Mieux, parce que (1) les quatre destinations principales sont à un appui au pouce au lieu de deux (ouvrir le tiroir, puis choisir) et le tiroir garde ce qui est long (workspaces, conversations, compte) ; (2) le cadre dans le CRM ne grossit pas (153 px contre 167) ; (3) la ligne « CRM » du tiroir, plus petite que les autres, disparaît au profit d'une entrée au même rang que Chat. **La condition** : deux barres empilées sont le point faible de la proposition (neuf destinations à l'écran dans le CRM). Elles tiennent parce que le dock est stable et fait de la même matière que la barre du CRM ; si la barre du CRM grossit (plus de cinq onglets) ou si le test au pouce montre des appuis qui tombent sur l'autre barre, **le repli est une seule barre** (le dock) avec les sections du CRM en bandeau sous l'en-tête. Revenir à l'existant seul n'est pas ce que je recommande : il coûte plus de place dans le CRM et cache les entrées principales derrière un geste. **À faire avant de s'engager** : un essai sur un vrai téléphone (je n'ai pu juger qu'une image).

**Écarts** : jetons DSH recopiés à la main (le code de DSH n'est pas dans ce dépôt) ; logo et icônes redessinés (celle de Creations est inventée : l'icône réelle n'a pas été vue) ; les écrans que les captures ne montrent pas (Chat, Automations, Creations, détail d'un espace, Usage limits, My subscription, Account, Referral, Settings) sont une note « écran existant, non redessiné » ; la barre du haut des pages est supposée ; le menu utilisateur est une feuille de bas d'écran (sur le web c'est une fenêtre flottante), « Theme → Assistant » et « Language → English » sont des lignes sans écran derrière ; l'app « Boutique » est inventée, pour montrer le cas de deux apps ; le repère de l'entrée active est en encre, pas en bleu seul (le bleu de DSH, `#4176e6`, fait 4,2 pour 1 sur blanc, sous les 4,5 d'un texte de 11 px) ; tout a été vu dans un navigateur de bureau à 390 px, **jamais au pouce sur un vrai téléphone**.

### Une seule barre, un tableau de bord, des icônes (suite de la demande de Miled, 2026-12-03)

Miled précise : Kaby a la main sur le DSH de l'ordinateur cloud, donc elle peut tout faire à la demande de la personne et **personnaliser l'expérience** ; le visuel doit être **le plus épuré possible**. Décisions de Miled : **une seule barre** (ce qui remplace les deux barres de D23), **moins de texte et plus d'icônes**, **un seul type d'affichage par page**, **un tableau de bord à la place de la page Kaby** (redondante avec le chat de l'app), un design moderne. Maquette : `?menu=bottom` (`?compare=1` montre l'ancien menu à côté).

- **Une barre** : le dock de l'app, **58 px** ; chaque entrée est une icône de 24 px et **son nom en petit dessous** (décision de Miled : libellés affichés), l'entrée active est dans une pastille. Le CRM n'a plus de barre d'onglets : son en-tête fait 52 px (burger ou retour, un mot, et le « + » de la page s'il y en a un). **Pas de bouton Kaby dans l'en-tête** : il doublait l'entrée « Chat » du bas (retour de Miled après l'essai sur téléphone) ; l'état de Kaby (en veille, en pause) reste dit par une ligne du tableau de bord. **Cadre de 110 px** (existant 167, deux barres 153) : le contenu passe de 592 px à **649 px** à 390 × 800. Les quatre noms tiennent à 360 px de large (83 px par entrée).
- **Tableau de bord** (la page d'accueil du CRM, qui remplace « Kaby » et « My Business ») : une tuile d'en-tête (pipeline ouvert, variation sur 12 semaines, courbe de 12 points) puis **onze tuiles identiques** (icône, nombre, un point de couleur quand quelque chose attend) : À valider (noire dès qu'il y en a), Tickets, Clients, Agenda, Catalogue, Projets, Base, Coffre, Accueil, Connexions, Changements. Une tuile ouvre sa liste. 543 px de haut : **tient sans défilement**.
- **Un type d'affichage par page** : le tableau de bord est fait de tuiles ; toute autre page est **une liste de lignes dans un seul bloc**, l'état dit par un point ou une icône, jamais par un badge. Plus de recherche, de pastilles, de bandeau et de cartes mélangés. Les deux pages qui mêlaient le plus : un ticket devient le message, le brouillon de Kaby et **un** bouton (la transcription est repliée) ; un client devient trois gestes ronds (appeler, SMS, e-mail) et des lignes (coordonnées, fil).
- **Libellés affichés** (décision de Miled) : nom de 12 px sous le nombre de chaque tuile, nom de 11 px sous chaque icône de la barre. Le tableau de bord (614 px) tient encore sans défilement. Le réglage `?labels=0` masque ceux des tuiles, pour comparer.
- **Burger plus grand, tiroir plus lisible** (demande de Miled) : le burger passe de 44 à **48 px** de cible et de 20 à **28 px** d'icône, au trait plus épais, dans l'app et dans le CRM. Le tiroir du burger : texte **17 px** en encre (au lieu de 14,5), lignes de **52 px** (au lieu de 38), icônes de 24 px, titres de section en gris foncé (le gris clair des jetons n'a que 3,7 pour 1), carte du compte de 64 px ; le menu du compte (feuille) suit : texte 16,5 px, lignes de 52 px. Il ne défile plus à 390 × 800.
- **Moderne** : grands rayons, un seul niveau de boîte, grands chiffres, appui = léger rétrécissement de 140 ms, aucune animation sur la navigation fréquente, mouvement réduit respecté (skill `emil-design-eng`) ; la courbe suit les règles de la skill `dataviz` (trait de 2 px, point final de 8 px cerclé, flèche verte avec texte neutre : une couleur d'état n'est jamais le seul signal). Aucune autre skill de design externe n'était disponible.
- **Kaby personnalise** : les tuiles (présence, ordre, libellés), le thème et les mots sont des **données que le CRM lit** ; Kaby, qui a le DSH, les change à la demande, et chaque changement est annulable (page Changements, déjà dessinée en D18 à D21). **Prix** : **S**, une liste de tuiles déclarative (id, icône, source du nombre) lue par le CRM ; rien côté serveur.

**Essai sur le téléphone de Miled (2026-12-03), ce qu'il a montré** : le téléphone est réglé sur une **taille de police de 1,45** (Android) : tout le texte s'affiche 45 % plus grand, ce que le navigateur de bureau ne montre pas. À ce réglage, la première version **débordait** : « Changements » sortait de sa tuile, « Automations » était coupé dans la barre, le grand chiffre de la tuile d'en-tête passait sur la courbe. Corrigé et revu sur le téléphone : la barre répartit la largeur selon les noms (aucun n'est coupé), les tuiles passent **à deux colonnes dès que quelque chose déborde** (on regarde le débordement, on ne devine pas l'échelle), la grande tuile s'empile, les titres du tiroir passent sur deux lignes, la carte du compte s'arrête avant sa flèche. Deux lignes du dessin ne tiennent donc plus « sans défilement » : à 1,45 le tableau de bord défile, ce qui est normal. **Règle pour la vraie app** : la tester à la taille de police du système la plus grande (1,45 et 2,0), pas seulement à 1,0.

**Vérifié sur le téléphone** (taille de police 1,45, clair) : **toutes les pages du CRM allégé** : tableau de bord, À valider, tickets et détail d'un ticket, clients et détail d'un client, agenda, catalogue, projets, base, coffre, accueil, connexions, changements, compte neuf, plus le tiroir du burger et le menu du compte. Ce que cette passe a montré et corrigé : (1) à une taille de police agrandie, un sous-titre était coupé par « … » dès la première ligne : les titres et sous-titres passent sur deux lignes (trois pour les changements, dont le texte est le but de la page) ; (2) dans « Base », les boutons Valider / Rejeter d'un fait à valider mangeaient la moitié du texte (« Remise annuelle : 10 % à partir … ») : ils passent sous le texte quand la taille est agrandie ; (3) une adresse longue (le lien de l'accueil, l'adresse du serveur MCP) était coupée au milieu sans issue : elle se coupe où il faut. Rien d'autre ne déborde : les listes, l'agenda, le catalogue, les projets, le coffre et la fiche client tenaient déjà. **Revu après correction** (mêmes réglages) : Base, Connexions, Changements, À valider, Tickets, et le tableau de bord en **mode sombre** : lisibles, rien ne déborde. Un reste, dit tel quel : dans « Changements », les descriptions longues restent coupées au bout de trois lignes (« Les m… ») ; le texte entier se demande à Kaby. **Pas vérifié sur le téléphone** : la taille de police 2,0, le mode sombre des autres pages que le tableau de bord, la taille réelle au pouce, et tout ce qui est écrit plus bas comme non vérifié.

**Redessiné ou seulement allégé** (dit tel quel) : *redessinés* : tableau de bord, À valider, Tickets, Clients, Catalogue, Projets, Agenda, Base, Coffre, Accueil, Connexions, Changements, détail d'un ticket, détail d'un client. *Gardés tels quels* : les feuilles (approbation, produit, rendez-vous, documents, coffre, « tout couper ») et le chat d'amorçage d'un nouveau compte. *Retirés de cette version* (ils restent dans l'ancienne) : le kanban, l'aperçu du chat, la liste d'outils MCP et les derniers appels, les créneaux libres ; Kaby les remplace par une demande. *Revenus après la décision D30* : la recherche (derrière une icône) et le contenu d'une collection.

**Ce qui n'est pas vérifié** : (1) la taille réelle au pouce (burger 48 px, lignes 52 px, noms de 11 px) ne se juge que sur un vrai téléphone ; (2) à plus de onze sujets (Kaby en ajoute), la grille défile : Kaby doit pouvoir en masquer ; (3) le chat d'amorçage d'un compte neuf reste dans le CRM (bouton « Commencer ») ; (4) le bleu de DSH (4,2 pour 1 sur blanc) n'est jamais un texte ici, seulement des icônes et la courbe ; (5) voir au-dessus pour ce qui a été vu sur le téléphone et ce qui ne l'a pas été.

### Fermer les menus, rendre les données accessibles, chercher (retour de Miled sur son essai, 2026-12-03)

Miled a relevé trois choses en essayant : le menu secondaire est **difficile à fermer**, **certaines données sont inaccessibles** (les projets), et la recherche manque (D30).

**Fermer un menu** (le tiroir du burger et le menu du compte). Cause : la seule sortie visible du tiroir était un pictogramme de panneau (40 px, à côté de la loupe), qui ne dit pas « fermer », plus une bande de page de 12 % à droite ; le menu du compte n'avait **aucune** sortie visible, seulement 20 px de fond grisé au-dessus de lui. Corrigé : (1) une **croix de 48 px** dans l'en-tête du tiroir ; (2) le tiroir prend **84 % de la largeur (340 px au plus)** au lieu de 88 %, donc une bande de page plus large reste à droite, et un appui dessus ferme ; (3) le menu du compte a une **poignée et une croix de 48 px** en haut, qui restent en haut quand il défile, et il laisse 120 px de fond grisé au-dessus (20 px avant, donc presque rien à toucher) ; (4) **glisser** : le tiroir vers la gauche, le menu du compte vers le bas ; (5) **le bouton Retour** du téléphone ferme d'abord le menu du compte, puis le tiroir, au lieu de quitter l'app (une entrée d'historique est ajoutée à l'ouverture, retirée à la fermeture). **Vérifié** : dans le navigateur de bureau, toutes les sorties (croix, fond, Retour une puis deux fois, poignée, glisser) ; sur le téléphone, la croix, l'appui sur la bande, le glisser du tiroir et du menu du compte. **Pas vérifié sur le téléphone** : le bouton Retour avec un vrai geste. Une règle de Chrome ignore les entrées d'historique ajoutées sans geste de la personne (une page ouverte par une adresse puis un menu ouvert par un script) : l'essai que j'ai fait a donc quitté la page ; avec un appui réel sur le burger, l'entrée devrait être comptée, mais je ne l'ai pas montré. À essayer par Miled : burger, puis Retour.

**Données inaccessibles : un principe.** Tout ce que le tableau de bord compte doit avoir un chemin jusqu'à son détail, et chaque ligne d'une liste doit s'ouvrir. Les **projets** n'avaient qu'une ligne sans suite ; une ligne de collection, de changement et un rendez-vous non plus. Corrigé : une **feuille de détail** (champs en lignes, documents d'une collection, texte entier d'un changement avec « Annuler » pour un changement, « Fermer » partout) ; le bouton principal est « Modifier avec Kaby », qui ouvre le chat de l'app (la modification se fait par Kaby, pas par un formulaire). Les lignes sont des boutons au clavier aussi. **Vu** dans le navigateur à 390 px : projet, collection (6 documents), changement (annulation et fermeture), rendez-vous. **Pas revu sur le téléphone à 1,45** : ces feuilles et la recherche. **Écart à connaître** : la maquette montre ces données parce qu'elles y sont écrites ; **le vrai magasin n'a que trois choses (contacts, entreprises, activités)**, donc les projets, tickets, catalogue, agenda, base et coffre n'ont aujourd'hui aucune donnée réelle derrière eux (voir le test plus bas).

**Recherche (D30).** Une loupe dans l'en-tête de Tickets, Clients, Catalogue, Projets et Base ; la touche ouvre un champ qui garde le focus pendant la frappe ; quitter la page ferme la recherche. **Vérifié** : Base (« soc » trouve deux lignes, « zzzz » dit « Aucun résultat », la liste revient), Tickets, Clients, Catalogue, Projets.

**Qui tient ces données : le DSH de l'ordinateur cloud de Kaby (précision de Miled).** Le DSH qui gère les données du CRM **est celui qui tourne sur l'ordinateur cloud de Kaby lui-même**. Conséquences : Kaby les lit et les change par ses outils locaux, sans passer par le serveur ; un assistant externe (le MCP du CRM, § 3 bis) les atteint **à travers un relais** vers cet ordinateur, et c'est lui qui applique les portées et la carte d'approbation ; **le serveur ne garde rien** (principe de l'ADR 0071 inchangé). Si l'ordinateur dort, le CRM est lisible seulement s'il garde une copie ; à décider avec les ordinateurs cloud (veille et réveil de l'ADR 0052).

### Rendre l'app mobile plus optimale : moins d'appuis, lisible partout, fluide, un tableau de bord utile (demande de Miled, 2026-12-03)

Miled a demandé les quatre axes proposés. Fait dans les maquettes (`audits/`, hors git) ; **rien n'a été revu sur le téléphone**, seulement dans le navigateur de bureau à 390 px.

**Moins d'appuis.** (1) **À valider** : chaque ligne montre l'**aperçu du brouillon** (sans la formule d'appel) et un **bouton rond « Envoyer »** : lire et envoyer tiennent en **un appui** au lieu de trois (ouvrir la feuille, lire, envoyer) ; toucher le corps de la ligne ouvre toujours la feuille complète. (2) **Pas de boîte de confirmation** : l'envoi part avec un message « Envoyé à Claire Bennett. **Annuler** » qui reste **6 secondes** ; Annuler remet le brouillon dans la liste (dans la vraie app, c'est un envoi différé de 6 secondes : à décider avant de le promettre). (3) Dans un ticket, « Approuver » envoie d'un appui (le brouillon est sous les yeux). (4) **Clients** : un bouton « Appeler » sur les seules lignes où quelqu'un attend (un point sur l'avatar), pas sur toutes (pour rester épuré). (5) Le tableau de bord ouvre une page par une ligne ou une tuile, au clavier aussi. **Écarté** : glisser sur une ligne pour agir (invisible tant qu'on ne le sait pas, et il entre en conflit avec le glisser du tiroir).

**Tableau de bord plus utile.** Une **seule ligne « maintenant »** en tête : ce qui attend la personne, avec son geste (la première réponse à valider et son bouton Envoyer ; à défaut le prochain rendez-vous du jour ; à défaut un identifiant refusé). La tuile de pipeline devient plus basse (76 px au lieu de 108) pour que **tout tienne encore sans défilement** à 390 × 800 (690 px de contenu pour 690 de hauteur). J'avais d'abord mis trois lignes : elles doublaient les tuiles et faisaient défiler ; je suis revenu à une. L'ordre des tuiles reste fixe (la mémoire du doigt compte plus qu'un tri par urgence ; l'urgence est dite par la ligne du haut, la tuile noire et les points).

**Lisible à toutes les tailles.** Test fait **sans le téléphone** (je n'ai pas changé sa taille de police) : j'ai multiplié les tailles de texte du CSS par 1,45 et par 2,0, en clair et en sombre, sur les **15 pages** du CRM, les feuilles (projet, collection, changement, rendez-vous, approbation, produit, appel), la recherche, le tiroir et le menu du compte, avec un contrôle automatique des débordements, des textes coupés et des cibles de moins de 40 px. **Trouvé et corrigé** : (1) dans une feuille d'approbation à 2,0, l'adresse e-mail dépassait de la boîte (elle se coupe maintenant) ; (2) le **message d'un client** (fiche d'un ticket) et le **fil d'un client** étaient coupés au bout de trois lignes alors qu'ils sont le but de la page : ils ne le sont plus ; (3) la carte du compte du tiroir coupait « Miled Es · Founder · private » à 2,0 : elle passe sur deux lignes ; (4) le sélecteur clair / sombre du menu du compte faisait 36 × 30 px : 44 × 40 ; (5) les interrupteurs (Accueil, Connexions) ont une zone d'appui plus large que leur dessin. **Après correction** : plus aucun débordement ni texte coupé à 1,45 et 2,0, clair et sombre. **Limites** : c'est une émulation du texte seul (pas le vrai réglage d'Android), les aperçus de brouillon, les descriptions de « Changements » et les lignes de l'agenda restent volontairement coupés à deux ou trois lignes (la feuille de détail montre le tout) ; le **vrai téléphone à 2,0 n'est pas essayé**.

**Fluidité.** Les feuilles montent de 22 px en 240 ms (courbe franche) et le fond s'éclaircit ; le tiroir glisse depuis la gauche ; le menu du compte monte ; le message d'envoi monte de 8 px. **Seulement à l'ouverture** (avant, une feuille rejouait son animation à chaque changement d'état), **jamais à la fermeture** (immédiate), jamais sur un changement de page (fréquent), et **rien si le mouvement est réduit** (avant, la feuille ne le respectait pas). L'appui sur une tuile, un bouton et une ligne a déjà son retour (140 ms). Le chargement et l'état vide existaient déjà.

**À décider** : l'envoi différé de 6 secondes dans la vraie app (D34 : un envoi annulable pendant 6 secondes, ou une confirmation ; je recommande l'annulation, plus rapide, à condition que « rien ne part » reste vrai pendant ce délai) ; et si « Appeler » sur une ligne doit ouvrir le composeur du téléphone (comme maintenant dans la maquette, par la feuille d'approbation) ou appeler tout de suite.

### Tester de vrais changements faits par une IA (question de Miled, 2026-12-03)

**Réponse : par la vraie porte, jamais en modifiant la base à la main.** Une modification directe saute ce qu'on veut justement éprouver : la validation, les portées, la carte d'approbation, le journal « Changements » et l'annulation. Elle ne sert qu'à **préparer** un état de départ (une graine) ou à **casser** exprès quelque chose (un fichier illisible) pour voir la réaction.

**Ce qui existe** : les outils `crm_*` de Kaby et le magasin (`packages/kybernos-plugin/crm-store.mjs`, le fichier `~/.dsh/kybernos/crm-data.json` ; chaque fonction prend un chemin de fichier, donc se teste sur une copie jetable, comme le fait `test-crm-and-assets-tools.mjs`). **Ce qui manque** : le magasin n'a **ni journal ni annulation** (une écriture remplace la donnée, rien ne garde l'avant). La page « Changements » (D18 à D21) suppose ce journal : c'est le **préalable** de tout test.

**Deux portes** : (a) Kaby, sur son ordinateur, par les outils `crm_*` et le document de réglages ; (b) un assistant externe (Claude, ChatGPT), par le MCP du CRM (§ 3 bis, à construire, portées `crm.read` / `crm.write`, carte d'approbation).

**Trois niveaux, du moins cher au plus cher**
1. **Sans modèle (S)** : on rejoue des appels d'outils (enregistrés, ou écrits avec des cas durs : texte très long, identifiant mal formé, texte de client piégé) sur une copie du magasin. On vérifie : accepté ou refusé comme prévu, le journal dit avant, après et auteur, **annuler rend l'état à l'octet près**, la page se dessine. Tourne dans la suite de tests, sans coût.
2. **Un vrai modèle sur une copie jetable (S à M)** : Kaby (ou un Claude branché sur les outils) reçoit une vraie demande (« mets l'agenda en premier », « passe en sombre », « ajoute une tuile Factures »), avec un plafond de dépense. On ne juge pas sa réponse mais **le résultat** : la différence du magasin et du document de réglages (D31), le contraste du thème choisi (liste vérifiée, D26), le rendu à 390 px **à 1,0 et à 1,45** sans débordement, l'annulation. C'est le test de vision fait à la main ce soir, rendu automatique (captures d'un navigateur) ; le téléphone reste le test final.
3. **Un assistant externe par le MCP (M, après le MCP)** : un vrai client connecté par OAuth à un serveur de développement, `crm.read` puis `crm.write` : la carte d'approbation, la limite d'appels, le refus d'un jeton d'une autre ressource, un ticket piégé qui ne fait pas plus que les portées. Même schéma que l'ADR 0062 ; le consentement d'un vrai client reste une étape de Miled.

**Règle de conception** : Kaby personnalise **par des données** (tuiles, ordre, thème pris dans la liste vérifiée, mots), validées par un schéma avant l'écriture, **pas en réécrivant le code du CRM**. Un changement de code (une nouvelle page) est une autre porte, plus risquée, à décider à part.

**Ordre** : le journal et ses tests de niveau 1, puis le niveau 2 sur une demande, puis le niveau 3 une fois le MCP là.

**Résultat du premier essai : Kaby modifie des infos du CRM (2026-12-03, niveau 1, sans modèle).** Fait **sur une copie jetable** du magasin (jamais sur les vraies données de Miled), en appelant les quatre outils `crm_*` comme Kaby les appelle, avec une petite commande à moi (dans mon dossier de travail, **pas dans le dépôt**), et en comparant la copie avant et après. **Ce qui marche** : créer un contact, le modifier, ajouter une activité (note, appel), changer l'étape d'une affaire ; les écritures sont bien visibles dans le fichier ; les refus sont honnêtes (identifiant inconnu, étape inconnue, texte vide : une erreur claire, rien d'écrit). **Ce que l'essai a montré** : (1) **il n'y a que quatre outils et trois sortes de données** : pas de suppression, pas d'écriture sur une entreprise, pas de lecture des activités, et rien pour les projets, tickets, catalogue, agenda, base ou coffre : la maquette promet douze pages, le magasin en tient trois ; (2) modifier un contact **exige le nom** même quand on ne change que le téléphone ; (3) la lecture ne rend pas le téléphone, le rôle, l'agent ni les notes (tel que ma commande les affichait ; le vrai DSH en dit peut-être plus : **non vérifié**) ; (4) **créer un contact avec une adresse e-mail déjà connue fusionne et écrase sans le dire** (lu dans le code, non rejoué avec un cas piégé) ; (5) **les étapes sont un choix fermé de quatre** : les étapes renommées de la maquette (« Contact », « Devis envoyé ») sont impossibles aujourd'hui ; (6) **pas de journal ni d'annulation** : la page « Changements » n'a rien sur quoi s'appuyer ; (7) `direction` et `unhandled` sont mal décrits dans les outils, donc un modèle les devinera. **À faire, dans cet ordre** : un journal (avant, après, auteur) et l'annulation ; `name` facultatif à la modification ; refuser ou signaler la fusion par e-mail ; exposer la suppression **avec carte d'approbation** et l'écriture d'entreprise ; lister les activités ; puis, seulement, les données des autres pages (S à M chacune, à décider page par page). **Pas fait** : le niveau 2 (un vrai modèle sur une demande en mots) et le niveau 3 (par le MCP).

## 7. Risques transverses

- **Budget** : un widget public laisse des inconnus consommer le budget du propriétaire. Plafond par visiteur, par site et par jour, **avant** d'ouvrir.
- **Injection** : e-mails, SMS, transcriptions, messages de visiteurs sont des **données**, jamais des ordres. L'agent visiteur n'a que lire-public et créer-ticket.
- **Données personnelles** : le CRM local est hors du registre RGPD du serveur (la personne est responsable de traitement) ; ce que le serveur garde (évènements, transcriptions du widget, enregistrements) suit la rétention en code (ADR 0021) : **durée encore à fixer** (ADR 0071 § 7.1). L'appelant doit être prévenu qu'on l'enregistre. LiveKit et Vercel AI Gateway doivent être inscrits au registre des sous-traitants avant tout appel client (ADR 0072 § 5).
- **Argent** : Kybernos ne touche pas aux cartes (Stripe) ; il reste les remboursements, litiges, TVA, KYC du commerçant. Jamais de Stripe réel sans ton go.
- **Dépôt public** : le CRM est dans l'open core (Apache-2.0) ; tout ce qui est serveur reste privé. Le widget côté serveur n'est pas dans le dépôt plugins.

## 8. Décisions qui sont à Miled

**Si tu valides le § 0** : D1 (= A), D3 (le widget répond via l'ordinateur de Kaby, relais serveur) et D10 (téléphone seul : oui) sont tranchées ; D4 est déjà dans le code de `front-desk`. Restent D2 (remplacée par les lots v2), D5 à D9, **D11, D12, D13** du § 0 **D14 à D17** du § 3 bis (MCP du CRM) **D18 à D21** du § 3 ter (première version à la création du compte) et **D22 à D29** du § 6 sont tranchées par Miled (D23 remplacée par D27) ; D29 (libellés affichés) et **D30 à D33** (recherche derrière une icône, tableau de bord déclaratif, taille de police du système, test par les vrais outils) sont tranchées aussi ; reste la forme du réglage de design (liste vérifiée, § 6). **Une précision de Miled (2026-12-03) tranche en pratique D1 et D14** : le DSH qui tient les données du CRM est celui de l'ordinateur cloud de Kaby (donc A, relais mince) ; à confirmer par lui.

| # | Décision | Ma recommandation |
|---|---|---|
| **D1** | **Où vivent les données ?** (A) CRM local + évènements serveur ; (B) CRM côté serveur (amende l'ADR 0071 § 6) | **A** pour les lots 0 à 3 ; ne décider B que si les assistants externes doivent lire le CRM ordinateur éteint |
| **D2** | L'ordre des lots de § 5 | Valider tel quel, ou dire quoi monter ou descendre |
| **D10** | **Mobile d'abord** (§ 6) : le CRM doit-il aussi marcher **depuis un téléphone seul, ordinateur éteint** ? Si oui, D1 penche vers B pour les données que le téléphone doit voir | Mobile d'abord : oui. Téléphone seul : à trancher avec D1 ; sinon on dit clairement « l'ordinateur doit tourner » |
| **D3** | Le widget répond-il **sans l'ordinateur allumé** (modèle appelé par le serveur, budget du propriétaire) ou seulement quand il tourne ? | Par le serveur, avec plafond dur par jour ; sinon un site « muet » la nuit |
| **D4** | Admin au téléphone : numéro enregistré = accueil seulement + carte d'approbation (recommandé) ; ou appel depuis l'app ; ou code à usage unique. Pas de voix | Numéro + carte d'approbation ; appel depuis l'app plus tard |
| **D5** | **NFC** : Tap to Pay (téléphone du commerçant) ou lecteur matériel ? France d'abord ? Faire la demande d'entitlement Apple dès maintenant (elle prend du temps) ? Compte Connect Standard du commerçant (comme `shoppoc`) ? | Tap to Pay, France, Connect Standard ; **lien / QR de paiement d'abord** ; demande Apple lancée en tâche de fond |
| **D6** | Que fait le « **checker** » du vault ? (a) tester qu'un secret marche, comme n8n ; (b) revue à deux avant usage ; (c) détecter un secret qui fuit | (a) ; (c) existe déjà dans le serveur ; (b) seulement si une équipe le demande |
| **D7** | RAG : seuil avant de le construire, et un drapeau public / interne par document | Pas de RAG avant ~50 pages ; drapeau dès le lot 2 |
| **D8** | Durée de conservation des évènements, transcriptions du widget et enregistrements (ADR 0071 § 7.1 reste ouvert) | 90 jours, raccourcissable par le propriétaire ; à confirmer avec le juriste |
| **D9** | Quels forfaits reçoivent widget, base de connaissances, minutes de voix (donnée du catalogue, pas du code) | Forfaits payants seulement, comme les assets |
| **D14** | **Forme du MCP du CRM** (§ 3 bis) : A relais mince, B sur l'ordinateur, C côté serveur | **A** ; C seulement si D1 passe à B |
| **D15** | **Un connecteur ou deux ?** Le MCP du CRM est-il un connecteur à part (consentement à part) ou les outils s'ajoutent-ils au MCP Kaby ? | **À part** : moins de droits par défaut, plus simple à expliquer |
| **D16** | **Quand l'ordinateur ne répond pas** : réponse claire sans rien faire (recommandé) ou petite copie en lecture seule sur le serveur (change D1) ? | Réponse claire ; la copie seulement si D10 est « oui » |
| **D17** | **Quelles portées au départ** : `crm.read` seule, ou aussi `crm.write` dès le premier lot ? | Lecture seule d'abord ; écriture au lot suivant, avec la carte d'approbation |
| **D18** | **Sur quoi repose le modèle « My Business »** (§ 3 ter) : le CRM actuel (magasin JSON, rien à migrer) ou `kybernos-db` (Tables, que la personne peut modifier elle-même) ? | Le CRM actuel pour le lot 0 ; Tables seulement si la personne doit changer les colonnes |
| **D19** | **Entrée de menu** : une seule ligne « My Business » (ce que DSH permet) ou un groupe dépliant (nouveau composant) ? | Une ligne ; la page porte sa navigation |
| **D20** | **Premier lancement sans ordinateur cloud** (le cas courant) : dans l'app avec les mêmes trois questions, ou proposer l'ordinateur d'abord ? | Dans l'app ; l'ordinateur arrive ensuite, avec les mêmes données |
| **D21** | **Qui paie la personnalisation initiale** (appels modèle) : le budget de bienvenue de la personne, ou offerte ? | Sur son budget de bienvenue, avec un plafond dur annoncé avant de commencer |

## 9. Pour la suite

Prochaine étape suggérée (mise à jour 2026-12-03, fin de la maquette) : **la maquette a assez servi**. (1) Miled l'essaie une fois sur son téléphone (burger puis Retour, une fiche projet, la recherche) ; (2) il tranche ou confirme **D1, D3, D6, D14, D18 et D16** (ce qui se passe quand l'ordinateur de Kaby dort), qui changent ce qu'on construit ; (3) j'écris l'ADR court « Agentic Workspace » (§§ 2 et 3) ; (4) premier code, **avec un go de Miled** : le **journal et l'annulation du magasin** (S), préalable de la page « Changements », de la personnalisation par Kaby (D31) et de tout test d'écriture par une IA. Rien à déployer, pousser ni toucher chez Stripe, Supabase, Vercel, Fly ou Telnyx pour avancer jusqu'au lot 2.
