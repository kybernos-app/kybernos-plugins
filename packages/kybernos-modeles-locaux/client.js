// ═══════════════════════════════════════════════════════════════════════════
// @local/kybernos-modeles-locaux — client: the « Local » page, drawn inside Settings ›
// AI Providers and Models (Providers › Local) through window.__KB_LOCAL__.
//
// One list, one filter: what a model is FOR (chat, pictures, private data, sorting,
// voice, documents). What runs it (Ollama, ONNX, LM Studio) is a plain tag on its card.
// The rest of the catalogue, a Hugging Face link and the wired models' context wait
// under « More models » (mock-up « IA locales », validated 2026-12-19).
//
//   1. DETECT  — GET /modeles-locaux/machine: the memory, what is installed.
//   2. INSTALL — POST /modeles-locaux/installer: one click, whatever the engine
//                (Ollama itself first when it is absent), followed and cancellable.
//   3. WIRE    — a model that chats goes into the model picker by itself:
//                remote.settings.mutate('llm-pi-ai', …), the SAME channel as the
//                native Models page.
//
// Honesty: nothing is simulated here. A missing datum is shown missing.
// ═══════════════════════════════════════════════════════════════════════════
window.__ModuleLoader__.load({
  id: '@local/kybernos-modeles-locaux',
  factory(require) {
    try {
      const React = require('react')
      const h = React.createElement

      const KB_NS = 'llm-pi-ai'
      const ROUTE_LOCALE = 'ollama-local'
      const BASE_LOCALE = 'http://127.0.0.1:11434/v1'
      const ROUTE_LMSTUDIO = 'lmstudio-local'
      const BASE_LMSTUDIO = 'http://127.0.0.1:1234/v1'

            // ── catalogue: the recommendations, sources cited ──────────────────
      // Last resort only (a host that does not know /modeles-locaux/catalogue yet): the same entries as the shipped
      // catalogue.json for these ids (a test pins it). Sizes: the Ollama registry's tag pages (15/10/2026); scores:
      // Artificial Analysis « Qwen3.5 small models » (05/03/2026). desc = the line under the name.
      const CATALOGUE_EMBARQUE = [
        { id: 'qwen3.5:9b', famille: 'q', initiale: 'Qw', tailleGo: 6.6, ramMin: 16, score: 'II 32 · MMMU-Pro 69 %',
          input: ['text', 'image'], badges: ['Vision', 'Tools', 'Thinking'],
          desc: 'kml.desc.9b' },
        { id: 'qwen3.5:4b', famille: 'q', initiale: 'Qw', tailleGo: 3.3, ramMin: 8, score: 'II 27 · MMMU-Pro 65 %',
          input: ['text', 'image'], badges: ['Vision', 'Tools'],
          desc: 'kml.desc.4b' },
        { id: 'qwen3.5:2b', famille: 'q', initiale: 'Qw', tailleGo: 2.7, ramMin: 8, score: 'II 16',
          input: ['text', 'image'], badges: ['Vision'],
          desc: 'kml.desc.2b' },
        { id: 'gemma4:e4b', famille: 'g', initiale: 'Gm', tailleGo: 6.6, ramMin: 16, score: 'native audio · built in',
          input: ['text', 'image', 'audio'], badges: ['Vision', 'Audio'],
          desc: 'kml.desc.gemma' },
        { id: 'qwen3:14b', famille: 'q', initiale: 'Qw', tailleGo: 9.3, ramMin: 16, score: 'tools · thinking (Q4, Ollama)',
          input: ['text'], badges: ['Tools', 'Thinking'],
          desc: 'kml.desc.14b' },
        { id: 'qwen3-coder:30b', famille: 'q', initiale: 'Qw', tailleGo: 19, ramMin: 32, score: 'MoE 30B-A3B · code (Q4, Ollama)',
          input: ['text'], badges: ['Code', 'Tools'],
          desc: 'kml.desc.coder30' },
        { id: 'gemma3:1b', famille: 'g', initiale: 'Gm', tailleGo: 0.8, ramMin: 4, score: 'Ollama library · 0.8 GB · 32K ctx',
          input: ['text'], badges: [],
          desc: 'kml.desc.gemma1b' },
      ]
      // The list the page works on. It starts as the built-in one above (the last resort: a host that does not know the route
      // yet, or no answer) and is replaced by what /modeles-locaux/catalogue says: the list shipped with this version, or the
      // signed online one. Module-level on purpose: the first-run wizard asks for the recommendation through the same list.
      let CATALOGUE = CATALOGUE_EMBARQUE
      // The cards that ship with the host's code and not with the catalogue: the ONNX models and PII-Tracer. `cible` is what is asked of the installer.
      let PETITS = []
      let kbCatalogueInfo = { source: 'embarque', publishedAt: null, online: null, nouveaux: [], hote: true }
      const kbAdopter = (rep) => {
        if (rep === null || typeof rep !== 'object' || rep.ok !== true || !Array.isArray(rep.models) || rep.models.length === 0) return false
        CATALOGUE = rep.models.map((x) => ({
          id: x.id, famille: x.famille, initiale: x.initiale, tailleGo: x.tailleGo, ramMin: x.ramMin, score: x.score === null || x.score === undefined ? '' : x.score,
          input: x.input, badges: x.badges, desc: x.desc, ajoute: x.ajoute, use: x.use, role: x.role, reco: x.reco === true,
        }))
        PETITS = Array.isArray(rep.small) ? rep.small.map((x) => ({ ...x, cible: x.cible === undefined ? x.id : x.cible, famille: '', ramMin: 0, score: '', input: [], badges: [], desc: x.role })) : []
        kbCatalogueInfo = { source: rep.source, publishedAt: rep.publishedAt, online: rep.online === undefined ? null : rep.online, nouveaux: Array.isArray(rep.nouveaux) ? rep.nouveaux : [], hote: true }
        return true
      }

      // ── i18n minimal (fr d'abord, en en repli) ───────────────────────────
      const KB_M_T = {
        'kml.lead': { fr: '{puce} · {ram} Go · environ {libre} Go libres pour les modèles', en: '{puce} · {ram} GB · about {libre} GB free for models' },
        'kml.detection': { fr: 'Lecture de cet ordinateur…', en: 'Reading this computer…' },
        'kml.usage': { fr: 'Usage', en: 'Use' },
        'kml.use.tout': { fr: 'Tout', en: 'All' },
        'kml.use.chat': { fr: 'Discuter', en: 'Chat' },
        'kml.use.vision': { fr: 'Lire des images', en: 'Read pictures' },
        'kml.use.privacy': { fr: 'Protéger mes données', en: 'Protect my data' },
        'kml.use.classify': { fr: 'Classer', en: 'Sort' },
        'kml.use.voice': { fr: 'Voix', en: 'Voice' },
        'kml.use.documents': { fr: 'Documents', en: 'Documents' },
        'kml.plus': { fr: 'Plus de modèles', en: 'More models' },
        'kml.lm.role': { fr: 'Déjà dans LM Studio', en: 'Already in LM Studio' },
        'kml.lm.arrete': { fr: 'LM Studio est installé. Démarre son serveur local pour utiliser ses modèles ici.', en: 'LM Studio is installed. Start its local server to use its models here.' },
        'kml.ollama.arrete': { fr: 'Ollama est arrêté : ouvre l’app Ollama pour utiliser ses modèles.', en: 'Ollama is stopped: open the Ollama app to use its models.' },
        'kml.sert.titre': { fr: 'Dans Kybernos', en: 'In Kybernos' },
        'kml.sert.chat': { fr: 'Apparaît dans le sélecteur de modèles une fois installé.', en: 'Shows in the model picker once installed.' },
        'kml.sert.privacy': { fr: 'Utilisé pour masquer les données privées avant l’envoi.', en: 'Used to hide private data before sending.' },
        'kml.sert.autre': { fr: 'Aucune page ne s’en sert encore. Les plugins peuvent l’appeler.', en: 'No page uses it yet. Plugins can call it.' },
        'kml.panel.licence': { fr: 'Licence', en: 'Licence' },
        'kml.panel.moteur': { fr: 'Moteur', en: 'Engine' },
        'kml.supprimer': { fr: 'Supprimer de cet ordinateur', en: 'Delete from this computer' },
        'kml.supprimer.echec': { fr: 'Suppression impossible.', en: 'Could not delete it.' },
        'kml.echec.fichier': { fr: 'Le fichier reçu n’est pas celui attendu : il a été effacé.', en: 'The file received is not the one expected: it was deleted.' },
        'kml.echec.ollama-absent': { fr: 'Ollama n’est pas installé : installe-le depuis ollama.com.', en: 'Ollama is not installed: install it from ollama.com.' },
        'kml.brancher': { fr: 'Utiliser', en: 'Use' },
        'kml.retirer': { fr: 'Retirer du sélecteur', en: 'Remove from the picker' },
        'kml.section': { fr: 'Dans le sélecteur de modèles', en: 'In the model picker' },
        // (13/10) Refresh = real scan for newly installed models, with a
        // visible "Searching…" state and a result line afterwards.
        'kml.scan.encours': { fr: 'Recherche…', en: 'Searching…' },
        'kml.scan.nouveaux': { fr: '{n} nouveau(x) modèle(s) installé(s) dans Ollama depuis la dernière vérification : {ids}', en: '{n} new model(s) installed in Ollama since the last check: {ids}' },
        'kml.scan.aucun': { fr: 'Aucun nouveau modèle installé dans Ollama depuis la dernière vérification.', en: 'No new model installed in Ollama since the last check.' },
        'kml.scan.bouton': { fr: 'Rechercher de nouveaux modèles', en: 'Search for new models' },
        'kml.scan.tag': { fr: 'Nouveau', en: 'New' },
        // (15/10) Refresh also asks the catalogue of models (signed, verified): each step below is a real call, in this order.
        'kml.scan.etape.ollama': { fr: 'Lecture des modèles installés…', en: 'Reading the installed models…' },
        'kml.scan.etape.machine': { fr: 'Mesure de cette machine…', en: 'Measuring this machine…' },
        'kml.scan.etape.catalogue': { fr: 'Recherche de nouveaux modèles compatibles…', en: 'Looking for new compatible models…' },
        'kml.cat.nouveaux': { fr: '{n} nouveau(x) modèle(s) au catalogue depuis le {date} : {ids}.', en: '{n} new model(s) in the catalogue since {date}: {ids}.' },
        'kml.cat.tiennent': { fr: '{k} tiennent dans les {ram} Go de cette machine.', en: '{k} fit this machine’s {ram} GB.' },
        'kml.cat.aucun': { fr: 'Catalogue à jour : publié le {date}, aucun nouveau modèle.', en: 'Catalogue up to date: published {date}, no new model.' },
        'kml.cat.horsligne': { fr: 'Catalogue en ligne injoignable : la liste du {date} est conservée.', en: 'The online catalogue could not be reached: keeping the list from {date}.' },
        'kml.cat.refuse': { fr: 'Catalogue en ligne refusé ({raison}) : la liste du {date} est conservée.', en: 'The online catalogue was refused ({raison}): keeping the list from {date}.' },
        'kml.cat.nokey': { fr: 'La recherche en ligne n’est pas encore activée : liste livrée avec cette version ({date}).', en: 'Online search is not active yet: showing the list shipped with this version ({date}).' },
        'kml.cat.off': { fr: 'La recherche en ligne est désactivée dans les réglages.', en: 'Online search is turned off in the settings.' },
        'kml.cat.hote': { fr: 'Redémarre Kybernos pour activer la recherche de nouveaux modèles.', en: 'Restart Kybernos to turn on the search for new models.' },
        'kml.cat.source.signe': { fr: 'Liste : catalogue signé · {date}', en: 'List: signed catalogue · {date}' },
        'kml.cat.source.livre': { fr: 'Liste : livrée avec cette version · {date}', en: 'List: shipped with this version · {date}' },
        'kml.cat.source.embarque': { fr: 'Liste : intégrée à la page (Kybernos à redémarrer pour la recherche en ligne)', en: 'List: built into the page (restart Kybernos for the online search)' },
        'kml.reco.tag': { fr: 'Recommandé', en: 'Recommended' },
        'kml.search': { fr: 'Rechercher un modèle…', en: 'Search a model…' },
        'kml.score.badge': { fr: 'Indice d’intelligence {n} (Artificial Analysis) : plus haut = mieux', en: 'Intelligence index {n} (Artificial Analysis): higher is better' },
        'kml.page.info': { fr: '{a}–{b} sur {n} modèles', en: '{a}–{b} of {n} models' },
        'kml.page.prev': { fr: 'Page précédente', en: 'Previous page' },
        'kml.page.next': { fr: 'Page suivante', en: 'Next page' },
        'kml.lourd.n': { fr: 'Trop lourds pour cette machine ({n})', en: 'Too heavy for this machine ({n})' },
        'kml.aucun': { fr: 'Aucun modèle ne correspond à cette recherche.', en: 'No model matches this search.' },
        'kml.detail.cmd': { fr: 'Commande', en: 'Command' },
        'kml.detail.recu': { fr: 'Reçu', en: 'Received' },
        'kml.detail.ligne': { fr: 'Dernière ligne', en: 'Last line' },
        'kml.detail.attente': { fr: 'en attente de la première réponse…', en: 'waiting for the first answer…' },
        'kml.etat.compatible': { fr: 'Compatible', en: 'Fits' },
        'kml.etat.juste': { fr: 'Juste', en: 'Tight' },
        'kml.etat.lourd': { fr: 'Trop lourd', en: 'Too heavy' },
        'kml.etat.inconnu': { fr: 'taille non mesurée', en: 'size not measured' },
        // The machine could not be measured: no verdict on any model (it used to read « Too heavy » on all of them).
        'kml.etat.indetermine': { fr: 'Mémoire non mesurée', en: 'Memory not measured' },
        'kml.machine.hote': { fr: 'L’assistant de cette page ne répond pas. Si l’appli vient d’être mise à jour, redémarre-la, puis appuie sur Réessayer.', en: 'This page’s helper is not answering. If the app was just updated, restart it, then press Retry.' },
        'kml.machine.echec': { fr: 'Cette machine n’a pas pu être mesurée : {raison}. Les modèles ne sont pas jugés tant qu’elle ne l’est pas.', en: 'This machine could not be measured: {raison}. No model is judged until it is.' },
        'kml.reessayer': { fr: 'Réessayer', en: 'Retry' },
        'kml.machine.ram': { fr: 'la taille de la mémoire est illisible', en: 'the memory size could not be read' },
        // An install that failed is told on the row that was pressed, in plain words (the CLI line is the tooltip).
        'kml.echec.titre': { fr: 'Échec de l’installation :', en: 'Install failed:' },
        'kml.echec.introuvable': { fr: 'Ollama n’a pas de modèle sous ce nom.', en: 'Ollama has no model under this name.' },
        'kml.echec.serveur': { fr: 'Le serveur Ollama ne répond pas : ouvre l’app Ollama, puis réessaie.', en: 'The Ollama server is not running: open the Ollama app, then try again.' },
        'kml.echec.disque': { fr: 'Le disque est plein.', en: 'The disk is full.' },
        'kml.echec.reseau': { fr: 'Le téléchargement a été interrompu (réseau). Vérifie la connexion, puis réessaie.', en: 'The download was interrupted (network). Check your connection, then try again.' },
        'kml.echec.occupe': { fr: 'Une autre installation est déjà en cours.', en: 'Another install is already running.' },
        'kml.echec.brew': { fr: 'Impossible d’installer Ollama tout seul : télécharge-le depuis ollama.com.', en: 'Ollama could not be installed by itself: download it from ollama.com.' },
        'kml.en.charge': { fr: 'en charge ≈ {go} Go', en: 'loaded ≈ {go} GB' },
        'kml.unit.go': { fr: 'Go', en: 'GB' },
        'kml.fermer': { fr: 'Fermer', en: 'Close' },
        'kml.installe': { fr: 'Installé', en: 'Installed' },
        'kml.panel.ici': { fr: 'Sur cet ordinateur', en: 'On this computer' },
        'kml.panel.rien': { fr: 'Rien n’en sort : pas de clé, pas de compte, rien à payer.', en: 'Nothing leaves it: no key, no account, no cost.' },
        'kml.panel.besoin': { fr: 'Ce qu’il lui faut', en: 'What it needs' },
        'kml.panel.telecharge': { fr: 'Téléchargement', en: 'Download' },
        'kml.panel.memoire': { fr: 'Mémoire pendant qu’il répond', en: 'Memory while it answers' },
        'kml.panel.budget': { fr: 'Ton budget', en: 'Your budget' },
        'kml.panel.score': { fr: 'Score', en: 'Score' },
        'kml.annuler': { fr: 'Annuler', en: 'Cancel' },
        'kml.retirer.id': { fr: 'Retirer {id}', en: 'Remove {id}' },
        'kml.installer': { fr: 'Installer', en: 'Install' },
        'kml.en.cours': { fr: 'téléchargement…', en: 'downloading…' },
        'kml.branche.tag': { fr: 'Branché', en: 'Wired' },
        'kml.resync': { fr: 'Resynchroniser', en: 'Re-sync' },
        'kml.resync.tip': { fr: 'Re-synchroniser la déclaration (niveaux de thinking…)', en: 'Re-sync the declaration (thinking levels…)' },
                // (01/10) Dedicated Settings section — the panel leaves the foot of the
                // native Models page for its own navigation entry.
        'kml.relance': { fr: 'relance Kybernos si absent du sélecteur', en: 'restart Kybernos if missing from the picker' },
        'kml.contexte': { fr: 'Contexte', en: 'Context' },
        'kml.erreur': { fr: 'Erreur', en: 'Error' },
        'kml.hf.ouvrir': { fr: 'Modèle personnalisé (Hugging Face)', en: 'Custom model (Hugging Face)' },
        'kml.hf.titre': { fr: 'Télécharger un modèle depuis Hugging Face', en: 'Download a model from Hugging Face' },
        'kml.hf.label': { fr: 'Lien Hugging Face', en: 'Hugging Face link' },
        'kml.hf.placeholder': { fr: 'https://huggingface.co/org/repo/…q4_k_m.gguf', en: 'https://huggingface.co/org/repo/…q4_k_m.gguf' },
        'kml.hf.verifier': { fr: 'Vérifier la compatibilité', en: 'Check compatibility' },
        'kml.hf.verif.encours': { fr: 'Vérification…', en: 'Checking…' },
        'kml.hf.exemple': { fr: 'Exemple :', en: 'Example:' },
        'kml.hf.telecharger': { fr: 'Télécharger via Ollama', en: 'Download via Ollama' },
        'kml.hf.champ.lien': { fr: 'Lien', en: 'Link' },
        'kml.hf.champ.format': { fr: 'Format', en: 'Format' },
        'kml.hf.champ.quant': { fr: 'Quantification', en: 'Quantization' },
        'kml.hf.champ.memoire': { fr: 'Mémoire (estimée)', en: 'Memory (estimated)' },
        'kml.hf.champ.gpu': { fr: 'Accélération', en: 'Acceleration' },
        'kml.hf.err.lien': { fr: 'Lien invalide.', en: 'Invalid link.' },
        'kml.hf.err.format': { fr: 'Le dépôt ne semble pas contenir de GGUF.', en: 'The repository does not look like a GGUF.' },
        'kml.hf.gguf': { fr: 'GGUF', en: 'GGUF' },
        'kml.hf.gguf.absent': { fr: 'GGUF non visible dans le lien', en: 'GGUF not visible in the link' },
        'kml.hf.metal': { fr: 'Metal (Apple Silicon)', en: 'Metal (Apple Silicon)' },
        'kml.hf.metal.cpu': { fr: 'CPU (accélérateur non détecté)', en: 'CPU (no accelerator detected)' },
        'kml.installer.hf.hors-champ': { fr: 'Trop lourd pour cette machine — rien ne sera téléchargé.', en: 'Too heavy for this machine — nothing will be downloaded.' },
        // (13/10) Catalogue descriptions — i18n wrap (was bare French only).
        'kml.desc.9b': { fr: 'Le meilleur sous 10B — rentre avec Kybernos + Chrome ouverts (16 Go).', en: 'Best under 10B — fits with Kybernos + Chrome open (16 GB).' },
        'kml.desc.4b': { fr: 'Marge maximale — le choix des machines à 8 Go.', en: 'Maximum headroom — the pick for 8 GB machines.' },
        'kml.desc.2b': { fr: 'Pour les petites machines : le plus petit des Qwen 3.5 avec la vision.', en: 'For small machines: the smallest Qwen 3.5 that does not trade away vision.' },
        'kml.desc.gemma': { fr: 'Alternative on-device si le 9B s\u2019avère lent.', en: 'On-device alternative if the 9B turns out slow.' },
        'kml.desc.14b': { fr: 'Génération précédente — au-dessus du budget avec Kybernos ouvert.', en: 'Previous generation — over budget with Kybernos open.' },
        'kml.desc.gemma1b': { fr: 'Gemma 3 (Google), version 1B : texte seul, contexte 32K. Pour 4 Go.', en: 'Gemma 3 (Google), 1B version: text only, 32K context. For 4 GB.' },
        'kml.desc.coder30': { fr: 'Hors budget sur cette machine — rien ne sera téléchargé.', en: 'Over budget on this machine — nothing will be downloaded.' },
      }
      // « fr » for the French of the product (the locale id « kybernos », or any fr*), « en » for every other language, translated
      // or not: the language of the page is what Kybernos resolved (the <html lang> is not reliable: it stays « en » under the
      // Language page's French and reads « kybernos » under DSH's own selector).
      const kbLocaleRead = () => {
        try {
          const l = String(typeof window.__KB_LANG_RESOLVE__ === 'function' ? window.__KB_LANG_RESOLVE__() : localStorage.getItem('kybernos.theme.lang')) // the stored choice when the resolver is not there yet (this bundle may load first)
          return l === 'kybernos' || l.split(/[-_]/)[0] === 'fr' ? 'fr' : 'en'
        } catch (e) { return 'en' }
      }
      // Text separator, locale-aware: French ' : ', English ': '.
      const sep = () => (String(kbLocaleRead()).toLowerCase().indexOf('fr') === 0 ? ' : ' : ': ')
      const m = (key, vars) => {
        let lang = 'en'
        try { lang = String(kbLocaleRead()) } catch (e) { lang = 'en' }
        const entry = KB_M_T[key]
        let text = entry === null || entry === undefined ? key : (entry[lang] !== undefined ? entry[lang] : entry.en)
        if (vars !== null && vars !== undefined) {
          for (const k of Object.keys(vars)) text = text.split('{' + k + '}').join(String(vars[k]))
        }
        return text
      }

      const kbUseWord = (u) => m('kml.use.' + u)

      // A built-in entry points at a string above; a catalogue entry carries its own { fr, en }.
      const descDe = (mod) => {
        if (typeof mod.desc === 'string') return m(mod.desc)
        if (mod.desc === null || typeof mod.desc !== 'object') return ''
        let lang = 'en'
        try { lang = String(kbLocaleRead()) } catch (e) { lang = 'en' }
        return typeof mod.desc[lang] === 'string' ? mod.desc[lang] : (typeof mod.desc.en === 'string' ? mod.desc.en : '')
      }
      const dateDe = (iso) => {
        try { return new Date(iso).toLocaleDateString(String(kbLocaleRead()) === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) } catch (e) { return String(iso).slice(0, 10) }
      }

      // KB-KML-PURE-BEGIN
      /** A number for the language of the page: the decimal comma is French only (« 8,3 »), every other language reads « 8.3 ». Pure. */
      const kbNum = (x, lang) => (lang === 'fr' ? String(x).replace('.', ',') : String(x))
      /** Models per page of the list (V-21: ten cards in one column read as a wall). */
      const KML_PAGE = 8
      const KML_RANG = { compatible: 0, juste: 1, inconnu: 2, lourd: 3 }
      /** The intelligence index in a catalogue line (« II 32 · MMMU-Pro 69 % » → 32): Artificial Analysis' number, the one the Models tab
       *  shows. null when the line quotes none (« Ollama library · 6.6 GB · 128K ctx »). Pure. */
      const kbScoreDe = (texte) => {
        const r = /(?:^|[^A-Za-z])II\s+(\d+(?:[.,]\d+)?)/.exec(String(texte === undefined || texte === null ? '' : texte))
        return r === null ? null : Number(r[1].replace(',', '.'))
      }
      /** What a catalogue line says once its intelligence index is taken out (« II 32 · MMMU-Pro 69 % · 6.6–7.6 GB » → « MMMU-Pro 69 % · 6.6–7.6 GB »):
       *  the card already shows the index as its own badge, and the line under the name must not say it a second time. Pure. */
      const kbScoreSansII = (texte) => String(texte === undefined || texte === null ? '' : texte).replace(/(^|·\s*)II\s+\d+(?:[.,]\d+)?\s*(?:·\s*)?/, '$1').replace(/\s*·\s*$/, '').trim()
      /** The order a person should read them in: the models that fit first (in the catalogue's own order of preference), then the tight
       *  ones, then those whose size is not known, the too-heavy ones last. Stable; `etatDe` answers compatible, juste, inconnu or lourd. Pure. */
      const kbOrdreAjuste = (liste, etatDe) => liste
        .map((mod, i) => ({ mod, i, r: KML_RANG[etatDe(mod)] === undefined ? 2 : KML_RANG[etatDe(mod)] }))
        .sort((a, b) => a.r - b.r || a.i - b.i)
        .map((x) => x.mod)
      /** One page of a list: the page asked for, held between 1 and the last. Pure. */
      const kbPagine = (liste, page, taille) => {
        const pages = Math.max(1, Math.ceil(liste.length / taille))
        const courante = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pages)
        const debut = (courante - 1) * taille
        return { page: courante, pages, debut, fin: Math.min(liste.length, debut + taille), tranche: liste.slice(debut, debut + taille), total: liste.length }
      }
      const kbNormalise = (t) => String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      /** A search over id, family, badges and description, accents and case ignored; every word typed must be found. Pure. */
      const kbChercher = (liste, q, texteDe) => {
        const mots = kbNormalise(q).split(/\s+/).filter((x) => x !== '')
        if (mots.length === 0) return liste
        return liste.filter((mod) => {
          const foin = kbNormalise([mod.id, mod.famille, (mod.badges || []).join(' '), texteDe(mod)].join(' '))
          return mots.every((w) => foin.indexOf(w) >= 0)
        })
      }
      /** The uses, in the order of the filter. */
      const KML_USES = ['chat', 'vision', 'privacy', 'classify', 'voice', 'documents']
      /** The cards of the page: the models that have a use, by use, the first choice of each use first. `etatDe` says how a model sits on this machine.
       *  A first choice too heavy for this machine gives its place to the largest of the same use that fits. Pure. */
      const kbCartes = (liste, etatDe) => KML_USES.flatMap((use) => {
        const de = liste.filter((mod) => mod.use === use)
        const tient = (mod) => etatDe(mod) !== 'lourd'
        const marque = de.find((mod) => mod.reco === true)
        const choix = marque === undefined ? undefined : (tient(marque) ? marque : de.filter(tient).sort((a, b) => b.tailleGo - a.tailleGo)[0])
        return de.map((mod) => ({ ...mod, reco: mod === choix })).sort((a, b) => Number(b.reco) - Number(a.reco))
      })
      /** Ollama lists « name » as « name:latest ». Pure. */
      const kbMemeModele = (a, b) => String(a).replace(/:latest$/, '') === String(b).replace(/:latest$/, '')
      // KB-KML-PURE-END

            // ── icons (Lucide paths, like the other plugins) ─────────────────
      const ICONS = {
        download: ['M12 3v12', 'M7 10l5 5 5-5', 'M4 21h16'],
        check: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M8 12l3 3 5-6'],
        refresh: ['M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M8 16H3v5'],
        search: ['M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M21 21l-4.35-4.35'],
        trash: ['M3 6h18', 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2', 'M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14', 'M10 11v6', 'M14 11v6'],
        link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
      }
      const Ic = (name, size) => {
        const d = ICONS[name]
        if (d === undefined) return null
        const w = size === undefined ? 16 : size
        return h('svg', { width: w, height: w, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false', style: { flex: 'none' } },
          d.map((p, i) => h('path', { d: p, key: i })))
      }

            // ── Hugging Face: link analysis, memory estimate (their logic,
            // honesty unchanged: an estimated datum is shown « estimated ») ─────
      const HF_QUANT_BITS = { Q2: 3.2, Q3: 3.6, IQ3: 3.4, IQ4: 4.25, Q4: 4.83, Q5: 5.5, Q6: 6.6, Q8: 8.5, BF16: 16, F16: 16, F32: 32 }
      const bitsDe = (quant) => {
        if (quant === null) return 4.83
        for (const cle of ['BF16', 'F32', 'F16', 'IQ4', 'IQ3', 'Q8', 'Q6', 'Q5', 'Q4', 'Q3', 'Q2']) {
          if (String(quant).toUpperCase().indexOf(cle) === 0) return HF_QUANT_BITS[cle]
        }
        return 4.83
      }
      const parseHF = (url) => {
        const li = String(url || '').trim()
        const u = li.match(/^https?:\/\/(?:huggingface\.co|hf\.co)\/([^\/\s?#]+)\/([^\/\s?#]+)/i)
        if (u === null) return { ok: false, verdict: 'lien' }
        const org = u[1]
        const repo = u[2].replace(/\.git$/, '')
        const estGGUF = /\.gguf($|\?|#)/i.test(li) || /gguf/i.test(repo)
        if (estGGUF === false) return { ok: false, verdict: 'format', org, repo }
        const mq = li.match(/(IQ\d_[A-Z0-9_]+|Q\d(?:_[A-Z0-9]+)*|BF16|F16|F32)/i)
        const quant = mq !== null ? mq[1].toUpperCase() : null
        const mp = (repo + ' ' + li).match(/(\d+(?:\.\d+)?)\s*[bB]\b/)
        const params = mp !== null ? parseFloat(mp[1]) : null
        const poidsGo = params !== null ? Math.round(params * bitsDe(quant) / 8 * 1.05 * 10) / 10 : null
        const enChargeGo = poidsGo !== null ? Math.round(poidsGo * 1.25 * 10) / 10 : null
        return { ok: true, org, repo, quant, params, poidsGo, enChargeGo, cible: 'hf.co/' + org + '/' + repo + (quant !== null ? ':' + quant : '') }
      }

            // ── styles: kbm-* controls (shared contract) + kml-* layout ──
            // If kybernos-models has already injected the kbm-* set (same classes, same
            // contract), only our own layout is injected again.
      const styles = (() => {
        const tags = new Set()
        return {
          insert(css, marque) {
            const tag = document.createElement('style')
            tag.dataset.plugin = marque
            tag.textContent = css
            document.head.append(tag)
            tags.add(tag)
            return () => { tags.delete(tag); tag.remove() }
          },
        }
      })()

      const KBM_CSS = "/* kbm-*: the contract shared by the Kybernos plugins (extract of dsh.css, scripts/build-model-catalog-css.mjs) */\n" +
        ".kbm-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: none; border-radius: 18px; cursor: pointer; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); background: transparent; padding: 0 14px; }\n" +
        ".kbm-btn:disabled { cursor: not-allowed; opacity: 0.4; }\n" +
        ".kbm-btn-md { height: 36px; }\n" +
        ".kbm-btn-sm { height: 28px; font-size: 12px; line-height: 18px; padding: 0 10px; border-radius: 14px; }\n" +
        ".kbm-btn-primary { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }\n" +
        ".kbm-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }\n" +
        ".kbm-btn-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }\n" +
        ".kbm-btn-outline { border: 0.5px solid var(--dsw-alias-border-l3); background: transparent; }\n" +
        ".kbm-btn-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }\n" +
        ".kbm-in-wrap { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px; border: 0.5px solid var(--dsw-alias-border-l4); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }\n" +
        ".kbm-in-wrap:focus-within { border-color: var(--dsw-alias-brand-primary); }\n" +
        ".kbm-in-icon { display: inline-flex; width: 16px; height: 16px; align-items: center; justify-content: center; color: var(--dsw-alias-label-tertiary); }\n" +
        ".kbm-in-input { flex: 1; min-width: 0; border: none; outline: none; background: transparent; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); }\n" +
        ".kml-root .kbm-in-input::placeholder { color: var(--dsw-alias-label-tertiary); }\n" +
        ".kbm-pill { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border: none; border-radius: 12px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }\n" +
        ".kbm-pill-interactive { cursor: pointer; }\n" +
        ".kbm-pill-interactive:hover { background: var(--dsw-alias-interactive-bg-hover); }\n" +
        ".kbm-pill-active { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-button-ghost-active-fill); box-shadow: inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border); }\n" +
        ".kbm-tag { display: inline-flex; align-items: center; border-radius: 999px; padding: 1px 8px; font-size: 11px; line-height: 17px; font-weight: 500; white-space: nowrap; }\n" +
        ".kbm-tag[data-tone='outline'] { border: 0.5px solid var(--dsw-alias-border-l4); color: var(--dsw-alias-label-tertiary); }\n" +
        ".kbm-tag[data-tone='neutral'] { background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary); }\n" +
        ".kbm-tag[data-tone='quiet'] { color: var(--dsw-alias-label-tertiary); }\n" +
        ".kbm-tag[data-tone='success'] { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); color: var(--dsw-alias-state-success-primary); }\n" +
        ".kbm-tag[data-tone='warning'] { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); color: var(--dsw-alias-state-warn-primary); }\n" +
        ".kbm-tag[data-tone='danger'] { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); color: var(--dsw-alias-state-error-primary); }\n" +
        "/* The tag inks are the state fills (2.1:1 on their pale tint in the light schemes): there they are pulled toward the text colour (audit A1-11). */\n" +
        "body:not([data-ds-dark-theme]) .kbm-tag[data-tone='success'] { color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 50%, var(--dsw-alias-label-primary)); }\n" +
        "body:not([data-ds-dark-theme]) .kbm-tag[data-tone='warning'] { color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 50%, var(--dsw-alias-label-primary)); }\n" +
        "body:not([data-ds-dark-theme]) .kbm-tag[data-tone='danger'] { color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 80%, var(--dsw-alias-label-primary)); }\n" +
        ".kml-scan-btn { display: inline-flex; align-items: center; gap: 4px; }\n" +
        ".kml-spin { display: inline-flex; animation: kml-rot 0.9s linear infinite; }\n" +
        "@keyframes kml-rot { to { transform: rotate(360deg); } }\n" +
        "@media (prefers-reduced-motion: reduce) { .kml-spin { animation: none; } }\n" +
        ".kml-scan-result { margin: 6px 0 0; font-size: 12px; }\n" +
        ".kml-scan-result[data-ok='true'] { color: var(--dsw-alias-state-success-primary); }\n" +
        ".kml-scan-result[data-ok='false'] { color: var(--dsw-alias-label-tertiary); }\n" +
        ".kbm-dot { position: relative; display: inline-block; flex: none; width: 10px; height: 10px; }\n" +
        ".kbm-dot::after { content: ''; position: absolute; inset: 20%; border-radius: 50%; background: currentColor; }\n" +
        ".kbm-dot[data-state='done'] { color: var(--dsw-alias-state-success-primary); }\n" +
        ".kbm-dot[data-state='warning'] { color: var(--dsw-alias-state-warn-primary); }\n" +
        ".kbm-dot[data-state='error'] { color: var(--dsw-alias-state-error-primary); }\n" +
        ".kbm-dot[data-state='idle'] { color: var(--dsw-alias-state-idle-primary); }\n"

      const KML_CSS = "/* kml-*: layout of the Local models panel (this bundle only — DSH tokens) */\n" +
        ".kbm-resync { cursor: pointer; font: inherit; border: none; background: none; padding: 0; position: relative; }\n" +
        ".kbm-resync::before { content: ''; position: absolute; inset: -3px 0; }\n" +
        ".kml-root { max-width: 720px; margin-bottom: 16px; }\n" +
        "/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */\n" +
        "body:not([data-ds-dark-theme]) .kml-root{--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}\n" +
        // One column: the role line needs the width (the page's own grid is for the providers).
        ".kml-root .kml-liste { grid-template-columns: minmax(0, 1fr); }\n" +
        ".kml-uses { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 14px; }\n" +
        ".kml-role { font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }\n" +
        ".kml-sert { font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }\n" +
        ".kml-pied .kml-ok { align-self: center; }\n" +
        ".kml-mod-chip[data-famille=''] { background: var(--dsw-alias-bg-layer-3); color: var(--dsw-alias-label-primary); }\n" +
        ".kml-ok { font-size: 12.5px; color: var(--dsw-alias-state-success-primary); white-space: nowrap; }\n" +
        "body:not([data-ds-dark-theme]) .kml-ok { color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 50%, var(--dsw-alias-label-primary)); }\n" +
        "@media (max-width: 600px) { .kml-uses { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } .kml-uses .kbm-pill { flex: none; height: 32px; } .kml-root .kml-mod-actions .kbm-btn-sm { height: 36px; border-radius: 18px; } .kml-root .kml-nom { min-height: 0; } .kml-root .kml-lead.kml-lead { flex-wrap: nowrap; justify-content: space-between; } .kml-lead .kml-soustitre { flex: 1; min-width: 0; } }\n" +
        ".kml-lead { display: flex; align-items: center; gap: 6px; margin: 0 0 12px; }\n" +
        ".kml-soustitre { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.5; }\n" +
        ".kml-hf-tete { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin: 0 0 12px; }\n" +
        ".kml-hf { display: flex; flex-direction: column; gap: 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); padding: 12px; margin: 0 0 12px; }\n" +
        ".kml-hf-sous { margin: 0; font-size: 14px; font-weight: 600; color: var(--dsw-alias-label-primary); }\n" +
        ".kml-hf-rangee { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }\n" +
        ".kml-hf-saisie { flex: 1; min-width: 260px; }\n" +
        ".kml-hf-ex { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }\n" +
        ".kml-hf-ex-lien { border: none; background: transparent; padding: 0; cursor: pointer; font-family: var(--ds-font-family-code, monospace); font-size: 12px; line-height: 18px; color: var(--dsw-alias-brand-primary); }\n" +
        ".kml-hf-ex-lien:hover { text-decoration: underline; }\n" +
        ".kml-hf-verdict { display: flex; flex-direction: column; gap: 4px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); border-top: 1px dashed var(--dsw-alias-border-l2); padding-top: 10px; }\n" +
        ".kml-hf-verdict b { font-weight: 500; color: var(--dsw-alias-label-primary); }\n" +
        ".kml-hf-avertis { margin: 2px 0 0; font-size: 13px; color: var(--dsw-alias-state-warn-primary); }\n" +
        ".kml-hf-cours { display: flex; align-items: center; gap: 10px; }\n" +
        ".kml-hf-cours .kml-prog { flex: 1; }\n" +
        ".kml-outils { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 10px; }\n" +
        ".kml-recherche { flex: 1; min-width: 180px; max-width: 320px; }\n" +
        ".kml-score { font-variant-numeric: tabular-nums; }\n" +
        ".kml-pager { display: flex; align-items: center; gap: 6px; padding: 4px 2px 8px; }\n" +
        ".kml-pager-info { margin-right: auto; font-size: 12px; color: var(--dsw-alias-label-tertiary); }\n" +
        ".kml-pager-num { min-width: 44px; text-align: center; font-size: 12px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }\n" +
        ".kml-fold { display: flex; align-items: center; gap: 6px; margin: 6px 0 8px; padding: 6px 2px; border: 0; background: none; cursor: pointer; font: inherit; font-size: 13px; color: var(--dsw-alias-label-secondary); }\n" +
        ".kml-fold:hover { color: var(--dsw-alias-label-primary); }\n" +
        ".kml-chev { display: inline-block; transition: transform .12s; }\n" +
        ".kml-chev.open { transform: rotate(90deg); }\n" +
        ".kml-detail { flex: 1 0 100%; display: flex; flex-direction: column; gap: 3px; padding: 8px 0 0 42px; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary); }\n" +
        ".kml-detail b { font-weight: 500; color: var(--dsw-alias-label-primary); }\n" +
        ".kml-detail code { font-family: var(--ds-font-family-code, monospace); font-size: 11.5px; overflow-wrap: anywhere; }\n" +
        ".kml-mod-chip { width: 30px; height: 30px; flex: none; display: inline-flex; align-items: center; justify-content: center; border-radius: 8px; font-size: 11px; font-weight: 700; letter-spacing: .3px; }\n" +
        ".kml-mod-chip[data-famille='q'] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color: var(--dsw-alias-brand-primary); }\n" +
        ".kml-mod-chip[data-famille='g'] { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 14%, transparent); color: var(--dsw-alias-state-success-primary); }\n" +
        "body:not([data-ds-dark-theme]) .kml-mod-chip[data-famille='g'] { color: color-mix(in srgb,var(--dsw-alias-state-success-primary) 55%,var(--dsw-alias-label-primary)); }\n" +
        ".kml-etat { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }\n" +
        ".kml-mod-actions { display: flex; align-items: center; gap: 8px; }\n" +
        ".kml-card { cursor: pointer; }\n" +
        ".kml-card .kml-prog { min-width: 60px; }\n" +
        ".kml-card .kml-mod-chip { width: 46px; height: 46px; border-radius: 12px; font-size: 13px; }\n" +
        ".kml-ondot { width: 7px; height: 7px; border-radius: 50%; margin-left: 8px; flex: none; background: var(--dsw-alias-state-success-primary); }\n" +
        ".kml-box { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 12px; font-size: 13px; line-height: 1.5; border: .5px solid color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 7%, transparent); }\n" +
        ".kml-box span { color: var(--dsw-alias-label-secondary); }\n" +
        ".kml-box p { margin: 2px 0 0; font-size: 12px; color: var(--dsw-alias-label-tertiary); }\n" +
        ".kml-faits-bloc { display: flex; flex-direction: column; gap: 6px; }\n" +
        ".kml-faits-titre { font-size: 13px; color: var(--dsw-alias-label-secondary); }\n" +
        ".kml-faits { margin: 0; padding: 0; list-style: none; border: .5px solid var(--dsw-alias-border-l2); border-radius: 12px; }\n" +
        ".kml-faits li { display: flex; justify-content: space-between; gap: 12px; padding: 9px 12px; font-size: 13px; border-top: .5px solid var(--dsw-alias-border-l1); }\n" +
        ".kml-faits li:first-child { border-top: 0; }\n" +
        ".kml-faits li span { color: var(--dsw-alias-label-secondary); }\n" +
        ".kml-faits b[data-tone='compatible'] { color: var(--dsw-alias-state-success-primary); }\n" +
        ".kml-faits b[data-tone='juste'] { color: var(--dsw-alias-state-warn-primary); }\n" +
        ".kml-faits b[data-tone='lourd'] { color: var(--dsw-alias-state-error-primary); }\n" +
        ".kml-prog { flex: 1; min-width: 90px; height: 6px; border-radius: 3px; background: var(--dsw-alias-bg-layer-3); overflow: hidden; }\n" +
        ".kml-prog-fill { height: 100%; border-radius: 3px; background: var(--dsw-alias-brand-primary); transition: width .4s ease; }\n" +
        ".kml-prog-texte { font-size: 13px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }\n" +
        ".kml-section { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-tertiary); margin: 14px 0 8px; }\n" +
        ".kml-vide { color: var(--dsw-alias-label-secondary); font-size: 14px; padding: 14px; background: var(--dsw-alias-bg-layer-1); border: 1px dashed var(--dsw-alias-border-l3); border-radius: 10px; margin: 0; }\n" +
        ".kml-rangee { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-height: 52px; padding: 8px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); margin: 0 0 8px; }\n" +
        ".kml-rangee-init { width: 26px; height: 26px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary); }\n" +
        ".kml-rangee-nom { font-family: var(--ds-font-family-code, monospace); font-size: 14px; font-weight: 500; color: var(--dsw-alias-label-primary); }\n" +
        ".kml-rangee-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-left: auto; }\n" +
        ".kml-rangee-meta .kbm-in-wrap { width: 132px; }\n" +
        ".kml-erreur { margin: 0 0 12px; font-size: 13px; color: var(--dsw-alias-state-error-primary); }\n" +
        // A failed install, under the row's description (wraps: the cause is a sentence); the machine that could not be measured.
        ".kml-mod-echec { font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary); white-space: normal; }\n" +
        ".kml-bandeau { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0 0 12px; padding: 10px 12px; border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }\n" +
        ".kml-bandeau > span { flex: 1; min-width: 220px; }\n" +
        ".kml-scan-source { margin: 0 0 10px; font-size: 12px; color: var(--dsw-alias-label-tertiary); }\n" +
        "@media (max-width: 720px) { .kml-hf-saisie { min-width: 100%; } }\n"

            // ── the local route's profile, and what Kybernos's first run uses of it ──
            // The panel (wire) and the first-run wizard (window.__KB_LOCAL__, further down) build
            // the route the same way: one place.
      const kbBuildProfile = (existing, mod, base) => {
        const prof = existing !== null && existing !== undefined ? JSON.parse(JSON.stringify(existing)) : {}
        if (typeof prof.api !== 'string' || prof.api.length === 0) prof.api = 'openai-completions'
        if (typeof prof.baseURL !== 'string' || prof.baseURL.length === 0) prof.baseURL = base === undefined ? BASE_LOCALE : base
                // pi-ai refuses a provider without a key (« No API key », measured 27/09)
                // even for a local engine that ignores it: a dummy key in the vault.
        if (typeof prof.apiKeyEnv !== 'string' || prof.apiKeyEnv.length === 0) prof.apiKeyEnv = 'OLLAMA_LOCAL_API_KEY'
        const modeles = Array.isArray(prof.models) ? prof.models.filter((x) => x && x.id !== mod.id) : []
                // The qwen3.5 « think » by default and Ollama's OpenAI endpoint only
                // switches that off through reasoning_effort (measured 27/09: « think:false »
                // ignored, « reasoning_effort:'none' » → immediate answer). So the levels
                // (off→none, low, medium, high) and the compat that lets pi-ai send the
                // parameter are declared — the selector shows up in DSH.
        const pense = /^(qwen3([.\-_]|$)|qwen3\.5|deepseek-r1|qwq)/.test(mod.id)
        const entree = { id: mod.id, name: mod.id, contextWindow: 32768, input: (mod.input || ['text', 'image']).slice() }
        if (pense === true) {
          entree.reasoningEfforts = { off: 'none', low: 'low', medium: 'medium', high: 'high' }
          entree.compat = { supportsReasoningEffort: true }
        }
        modeles.push(entree)
        prof.models = modeles
        return prof
      }
            // The recommendation: the LARGEST model that fits the measured RAM. The catalogue is sorted from the
            // largest to the smallest: the first one that passes the filter IS the largest that fits (measured 27/09:
            // taking the LAST one gave « Recommended » to gemma4:e4b instead of the 9B).
      const kbRecommend = (ramGo) => {
        const possibles = CATALOGUE.filter((mod) => (mod.use === undefined || mod.use === 'chat' || mod.use === 'vision')).filter((mod) => ramGo === null || ramGo === undefined || mod.ramMin <= ramGo)
        return possibles.length > 0 ? possibles[0] : null
      }

      // <fit:begin> (test-fit.mjs cuts this block out of the file as it is: no React, no DOM, no m() in it)
      // Memory a model needs once loaded ≈ file size × 1.25 (KV cache + runtime): estimated, shown as such.
      const kbEnCharge = (mod) => (mod.tailleGo === null ? null : Math.round(mod.tailleGo * 1.25 * 10) / 10)
      // How a model sits on this machine: 'compatible' ≤ budget (RAM − 5 GB), 'juste' ≤ RAM, 'lourd' above; 'inconnu' when the
      // model's size is not known. A machine that could not be measured (ramGo null: the probe failed, or sysctl said
      // nothing) gives 'indetermine', NO verdict: it used to fall through to 'lourd', so a failed probe marked every model
      // « Too heavy » and disabled Install, the one already wired included.
      const kbEtat = (mod, ramGo) => {
        const ec = kbEnCharge(mod)
        if (ec === null) return 'inconnu'
        if (ramGo === null || ramGo === undefined) return 'indetermine'
        if (ec <= Math.max(1, ramGo - 5)) return 'compatible'
        if (ec <= ramGo) return 'juste'
        return 'lourd'
      }
      // Why a pull failed, from the last line `ollama pull` printed: { cle, brut }. `cle` is a kml.echec.* key when the cause
      // is a known one (null otherwise), `brut` the line without its « Error: » (Ollama prints its own, and the panel used to
      // add another: « Error: Error: pull model manifest… »).
      const kbCauseEchec = (ligne) => {
        const brut = String(ligne === null || ligne === undefined ? '' : ligne).replace(/^(?:\s*error:\s*)+/i, '').trim()
        let cle = null
        // Order matters: « pull model manifest: Get …: dial tcp … no such host » is the network, not a missing model.
        if (/could not connect to ollama|connection refused|ollama server/i.test(brut)) cle = 'kml.echec.serveur'
        else if (/not the file expected|larger than expected|MISMATCH/i.test(brut)) cle = 'kml.echec.fichier'
        else if (/no space left|disk full|not enough space/i.test(brut)) cle = 'kml.echec.disque'
        else if (/timeout|timed out|\beof\b|no such host|dial tcp|network is unreachable|connection reset|^NETWORK|^GONE/i.test(brut)) cle = 'kml.echec.reseau'
        else if (/file does not exist|manifest.*(?:not found|unknown)/i.test(brut)) cle = 'kml.echec.introuvable'
        return { cle, brut: brut.slice(0, 200) }
      }
      // What the host answers when it refuses to start an install (error code → key), for the row that was pressed.
      const KB_REFUS = { occupe: 'kml.echec.occupe', 'ollama-absent': 'kml.echec.ollama-absent', 'brew-indisponible': 'kml.echec.brew' }
      const kbRefusInstall = (code) => (Object.prototype.hasOwnProperty.call(KB_REFUS, code) ? KB_REFUS[code] : null)
      // A model id that has a row in the list (the engine, and a Hugging Face reference, are told elsewhere).
      const kbEstLigne = (cible) => cible !== 'ollama' && String(cible).indexOf('hf.co/') !== 0
      // <fit:end>

      // ── service access ───────────────────────────────────────────────────
      let kbCtx = null
      const kbMApi = () => {
        const c = kbCtx
        if (c === null || c === undefined || c.remote === null || c.remote === undefined) return null
        return { settings: c.remote.settings === undefined ? null : c.remote.settings }
      }
      const jsonGet = async (chemin) => {
        const r = await fetch(chemin, { headers: { 'content-type': 'application/json' } })
        const t = await r.text()
        try { return JSON.parse(t) } catch (e) { return { ok: false, error: 'reponse' } }
      }
      const jsonPost = async (chemin, corps) => {
        const r = await fetch(chemin, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps === undefined ? {} : corps) })
        const t = await r.text()
        try { return JSON.parse(t) } catch (e) { return { ok: false, error: 'reponse' } }
      }

      // ── le panneau ───────────────────────────────────────────────────────
      const LigneContexte = (props) => {
        const [valeur, setValeur] = React.useState(String(props.modele.contextWindow === undefined || props.modele.contextWindow === null ? '' : props.modele.contextWindow))
        React.useEffect(() => { setValeur(String(props.modele.contextWindow === undefined || props.modele.contextWindow === null ? '' : props.modele.contextWindow)) }, [props.modele.contextWindow])
        const valider = () => {
          const n = Number(valeur.trim())
          if (valeur.trim() !== '' && Number.isFinite(n) && n > 0 && n !== props.modele.contextWindow) props.onContexte(n)
        }
        return h('span', { className: 'kbm-in-wrap' },
          h('input', {
            className: 'kbm-in-input', value: valeur, inputMode: 'numeric',
            title: m('kml.contexte') + ' (tokens)', 'aria-label': m('kml.contexte') + ' ' + props.modele.id,
            onChange: (e) => setValeur(e.target.value),
            onBlur: valider,
            onKeyDown: (e) => { if (e.key === 'Enter') valider() },
          }))
      }

      // A model id that has a card on the page: its failure is told there.
      const aUneCarte = (cible) => kbEstLigne(cible) || PETITS.some((x) => x.cible === cible)
      const Panel = () => {
        const [machine, setMachine] = React.useState(null)
        // null = no failure; 'hote' = the page's helper in DSH does not answer; any other string = the reason the host gave.
        const [machineErreur, setMachineErreur] = React.useState(null)
        const [job, setJob] = React.useState(null)
        const [erreur, setErreur] = React.useState(null)
        // Why an install failed, per model id: told on the row that was pressed (the page header is out of sight on a long list).
        const [echecs, setEchecs] = React.useState({})
        const [usage, setUsage] = React.useState('tout')
        const [plus, setPlus] = React.useState(false)
        const [ollamaLocal, setOllamaLocal] = React.useState(null)
        const [lmLocal, setLmLocal] = React.useState(null)
        const [hfOuvre, setHfOuvre] = React.useState(false)
        const [hfUrl, setHfUrl] = React.useState('')
        const [hfPhase, setHfPhase] = React.useState('idle')
        const [hfResult, setHfResult] = React.useState(null)
        const [revision, setRevision] = React.useState(null)
        const [writable, setWritable] = React.useState(true)
        // Refresh scan: 'inactif' | 'encours' | 'fini' + the ids found new.
        const [scan, setScan] = React.useState('inactif')
        const [scanNouveaux, setScanNouveaux] = React.useState(null)
        // Which real call is running (ollama → machine → catalogue), and what the catalogue answered.
        const [scanEtape, setScanEtape] = React.useState(null)
        const [catBilan, setCatBilan] = React.useState(null)
        const [catRev, setCatRev] = React.useState(0)
        // « More models »: what is typed, the page, the too-heavy fold, and the download's details.
        const [recherche, setRecherche] = React.useState('')
        const [page, setPage] = React.useState(1)
        const [lourdsOuverts, setLourdsOuverts] = React.useState(false)
        // The model whose panel is open on the right (mock-up v11).
        const [ouvert, setOuvert] = React.useState(null)
        React.useEffect(() => {
          if (ouvert === null) return undefined
          const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); setOuvert(null) } }
          document.addEventListener('keydown', key, true)
          return () => document.removeEventListener('keydown', key, true)
        }, [ouvert])
        const jobVivant = React.useRef(null)

                // ── real reads ─────────────────────────────────────────────────────
        const chargerMachine = React.useCallback(async (force) => {
          try {
            const r = await jsonGet('/modeles-locaux/machine' + (force === true ? '?force=1' : ''))
            if (r.ok === true) { setMachine(r.machine); setMachineErreur(null) }
            // A route that is not there answers with a page, not JSON ('reponse'): same as a refused connection.
            else setMachineErreur(r.error === 'reponse' ? 'hote' : String(r.error || 'machine'))
          } catch (e) { setMachineErreur('hote') }
        }, [])
        // Refresh = a REAL interrogation of the Ollama server (/api/tags via
        // /modeles-locaux/decouvrir), diffed against the ids seen last time.
        // The button shows "Searching…" while it runs, then the result.
        const lancerScan = React.useCallback(async () => {
          setScan('encours')
          setCatBilan(null)
          setScanEtape('ollama')
          try {
            const r = await jsonPost('/modeles-locaux/decouvrir', {})
            if (r.ok === true) setScanNouveaux(Array.isArray(r.nouveaux) ? r.nouveaux : [])
            else setScanNouveaux([])
          } catch (e) { setScanNouveaux([]) }
          setScanEtape('machine')
          await chargerMachine(true)
          setScanEtape('catalogue')
          // The catalogue of models: the host verifies the signature before it believes a word (see modeles-catalogue.mjs).
          let bilan = null
          try {
            const r = await jsonPost('/modeles-locaux/catalogue', { op: 'refresh' })
            if (r !== null && r.ok === true && kbAdopter(r) === true) bilan = { ok: true, online: r.online, nouveaux: kbCatalogueInfo.nouveaux, depuis: r.depuis, publishedAt: r.publishedAt, source: r.source }
            else bilan = { ok: false, hote: false }
          } catch (e) { bilan = { ok: false, hote: false } }
          if (bilan.ok === false) kbCatalogueInfo = Object.assign({}, kbCatalogueInfo, { hote: false })
          setCatBilan(bilan)
          setCatRev((n) => n + 1)
          setScanEtape(null)
          setScan('fini')
        }, [chargerMachine])
        // The list on screen at load: what the host holds on disk (no network).
        React.useEffect(() => {
          let vivant = true
          jsonGet('/modeles-locaux/catalogue').then((r) => { if (vivant === true && kbAdopter(r) === true) setCatRev((n) => n + 1) }).catch(() => { /* host without the route: the built-in list stays */ })
          return () => { vivant = false }
        }, [])
        const chargerDoc = React.useCallback(async () => {
          const api = kbMApi()
          if (api === null || api.settings === null) return
          try {
            const resp = await api.settings.describe()
            if (resp === null || resp.ok !== true) return
            setWritable(resp.value.writable === true)
            const namespaces = Array.isArray(resp.value.namespaces) ? resp.value.namespaces : []
            const vue = namespaces.filter((n) => n.ns === KB_NS)[0]
            if (vue === undefined) return
            if (typeof vue.revision === 'number') setRevision(vue.revision)
            const value = vue.value && typeof vue.value === 'object' ? vue.value : {}
            const providers = value.providers && typeof value.providers === 'object' ? value.providers : {}
            const prof = providers[ROUTE_LOCALE]
            setOllamaLocal(prof && typeof prof === 'object' ? prof : null)
            const lm = providers[ROUTE_LMSTUDIO]
            setLmLocal(lm && typeof lm === 'object' ? lm : null)
          } catch (e) { /* the panel keeps its state — Re-check reads again */ }
        }, [])

                // ── the install job, polled every 600 ms ───────────────────────────
        React.useEffect(() => {
          if (job === null || job.running !== true) return undefined
          const t = setInterval(async () => {
            const r = await jsonGet('/modeles-locaux/installation')
            if (r.ok === true && r.job !== null && r.job !== undefined) {
              setJob(r.job)
              if (r.job.running !== true && jobVivant.current !== null) {
                clearInterval(jobVivant.current)
                jobVivant.current = null
                chargerMachine(true)
                const cible = String(r.job.cible || '')
                const cause = kbCauseEchec(r.job.ligne || r.job.cmd)
                // A model's failure goes on its own row; the engine's and a Hugging Face reference's (no row) keep the banner.
                if (r.job.ok !== true && r.job.annule !== true && aUneCarte(cible) === true) {
                  setEchecs((avant) => Object.assign({}, avant, { [cible]: cause }))
                  setErreur(null)
                } else {
                  setErreur(r.job.ok === true || r.job.annule === true ? null : (m('kml.erreur') + sep() + (cause.cle !== null ? m(cause.cle) : cause.brut)))
                  // A model that chats goes into the picker by itself: that is what it was installed for.
                  const recu = r.job.ok === true ? CATALOGUE.find((x) => x.id === cible) : undefined
                  if (recu !== undefined && (recu.use === undefined || recu.use === 'chat' || recu.use === 'vision')) kbConnect(cible).then(chargerDoc)
                  if (r.job.ok === true) setEchecs((avant) => { const suite = Object.assign({}, avant); delete suite[cible]; return suite })
                }
              }
            }
          }, 600)
          jobVivant.current = t
          return () => { clearInterval(t); jobVivant.current = null }
        }, [job === null ? null : (job.running === true ? 'cours' : 'fini'), chargerMachine])

        React.useEffect(() => {
          chargerMachine(false)
          chargerDoc()
          // A download goes on while the page is closed: it is shown again when the page comes back.
          jsonGet('/modeles-locaux/installation').then((r) => { if (r.ok === true && r.job !== null && r.job !== undefined && r.job.running === true) setJob(r.job) }).catch(() => {})
        }, [chargerMachine, chargerDoc])

        // ── actions ────────────────────────────────────────────────────────
        const installer = async (cible, avecMoteur) => {
          setErreur(null)
          setEchecs((avant) => { if (avant[cible] === undefined) return avant; const suite = Object.assign({}, avant); delete suite[cible]; return suite })
          let r = null
          try { r = await jsonPost('/modeles-locaux/installer', { cible, installeMoteur: avecMoteur === true }) } catch (e) { r = { ok: false, error: 'hote' } }
          if (r.ok !== true) {
            // The refusal is told where the person pressed: on the row of a catalogue model, in the banner otherwise.
            const cle = r.error === 'hote' || r.error === 'reponse' ? 'kml.machine.hote' : kbRefusInstall(r.error)
            if (aUneCarte(cible) === true) {
              setEchecs((avant) => Object.assign({}, avant, { [cible]: { cle, brut: String(r.error || 'refus') + (r.astuce ? ' — ' + r.astuce : '') } }))
            } else {
              setErreur(m('kml.erreur') + sep() + (cle !== null ? m(cle) : String(r.error || 'refus') + (r.astuce ? ' — ' + r.astuce : '')))
            }
            return
          }
          setJob({ cible, cmd: r.cmd, running: true, pct: null, octets: null, ligne: '' })
        }
        const verifierHF = () => {
          if (hfUrl.trim() === '') return
          setHfResult(parseHF(hfUrl))
          setHfPhase('done')
        }
        const annuler = async () => { await jsonPost('/modeles-locaux/annuler', {}) }
        const muter = async (ops) => {
          const api = kbMApi()
          if (api === null || api.settings === null) { setErreur(m('kml.erreur') + ' : remote.settings absent'); return false }
          try {
            const raw = await api.settings.mutate(KB_NS, ops, revision)
            const resp = raw === null || raw === undefined ? { ok: false } : raw
            if (resp.ok !== true) {
              setErreur(m('kml.erreur') + sep() + String(resp.error && (resp.error.code || resp.error.message) ? (resp.error.code || resp.error.message) : 'refus'))
              return false
            }
            if (resp.value && typeof resp.value.revision === 'number') setRevision(resp.value.revision)
            await chargerDoc()
            return true
          } catch (e) {
            setErreur(m('kml.erreur') + sep() + String(e && e.message ? e.message : e))
            return false
          }
        }
        const brancher = async (mod) => {
          if (mod.engine === 'lmstudio') await muter([{ op: 'set', path: ['providers', ROUTE_LMSTUDIO], value: kbBuildProfile(lmLocal, mod, BASE_LMSTUDIO) }])
          else await muter([{ op: 'set', path: ['providers', ROUTE_LOCALE], value: kbBuildProfile(ollamaLocal, mod) }])
        }
        const debrancher = async (id, lm) => {
          const [route, declare] = lm === true ? [ROUTE_LMSTUDIO, lmLocal] : [ROUTE_LOCALE, ollamaLocal]
          if (declare === null) return
          const prof = JSON.parse(JSON.stringify(declare))
          const modeles = Array.isArray(prof.models) ? prof.models.filter((x) => x && x.id !== id) : []
          if (modeles.length === 0) { await muter([{ op: 'unset', path: ['providers', route] }]); return }
          prof.models = modeles
          await muter([{ op: 'set', path: ['providers', route], value: prof }])
        }
        // An ONNX model's files are this plugin's own: the only ones it can take away.
        const supprimer = async (mod) => {
          let r = null
          try { r = await jsonPost('/modeles-locaux/supprimer', { cible: mod.cible }) } catch (e) { r = { ok: false } }
          setErreur(r.ok === true ? null : m('kml.supprimer.echec'))
          setOuvert(null)
          await chargerMachine(true)
        }
        const majContexte = async (id, contexte) => {
          if (ollamaLocal === null) return
          const prof = JSON.parse(JSON.stringify(ollamaLocal))
          prof.models = (Array.isArray(prof.models) ? prof.models : []).map((x) => (x && x.id === id ? Object.assign({}, x, { contextWindow: contexte }) : x))
          await muter([{ op: 'set', path: ['providers', ROUTE_LOCALE], value: prof }])
        }

                // ── derived values ─────────────────────────────────────────────────
        const ramGo = machine !== null && machine.ramGo !== null ? machine.ramGo : null
        const budgetGo = ramGo === null ? null : Math.max(1, ramGo - 5)
        const installees = machine !== null && Array.isArray(machine.ollama.models) ? machine.ollama.models : []
        const branchees = ollamaLocal !== null && Array.isArray(ollamaLocal.models) ? ollamaLocal.models : []
        // Loaded size and fit: kbEnCharge / kbEtat above (an unmeasured machine gives no verdict).
        const enChargeDe = kbEnCharge
        const etatDe = (mod) => kbEtat(mod, ramGo)
        // The machine not measured yet: nothing is « too heavy » (the list would fold while it is being read).
        const etatListe = (mod) => (ramGo === null ? 'inconnu' : etatDe(mod))
        const onnxInstalles = machine !== null && machine.onnx && Array.isArray(machine.onnx.models) ? machine.onnx.models : []
        const lmstudio = machine !== null && machine.lmstudio ? machine.lmstudio : { present: false, server: false, models: [] }
        const lmBranches = lmLocal !== null && Array.isArray(lmLocal.models) ? lmLocal.models : []
        // The page: the models that have a use, then what LM Studio holds (it chats).
        const cartes = kbCartes(CATALOGUE.concat(PETITS), etatListe)
        const dernierChat = cartes.reduce((n, mod, i) => (mod.use === 'chat' ? i + 1 : n), 0)
        cartes.splice(dernierChat, 0, ...lmstudio.models.map((id) => ({ id, engine: 'lmstudio', use: 'chat', initiale: 'LM', famille: '', tailleGo: null, score: '', input: ['text'], badges: [], desc: '', role: 'kml.lm.role' })))
        const montrees = cartes.filter((mod) => usage === 'tout' || mod.use === usage)
        // Ids found by the last Refresh scan: highlighted with a "New" tag.
        const idsNouveaux = new Set((scanNouveaux !== null ? scanNouveaux.map((x) => x.id) : []).concat(catBilan !== null && catBilan.ok === true ? catBilan.nouveaux : []))
        const trouves = kbChercher(CATALOGUE.filter((mod) => mod.use === undefined), recherche, (mod) => descDe(mod) + ' ' + (mod.score || ''))
        const ordonnes = kbOrdreAjuste(trouves, etatListe)
        // The ones that fit are paged; the too-heavy ones wait under a fold (still reachable, never in the way).
        const lourds = ordonnes.filter((mod) => etatListe(mod) === 'lourd')
        const visibles = ordonnes.filter((mod) => etatListe(mod) !== 'lourd')
        const pageDe = kbPagine(visibles, page, KML_PAGE)
        // A model of the list is a card of the page's own grid (kbpv-card, as every provider: mock-up v11, 2026-12-08); the card opens the
        // same panel on the right as every provider (kbpv-drawer) with what it needs and its action. kybernos-models owns those classes.
        const etatMot = (etat) => m('kml.etat.' + etat)
        const dotDe = (etat) => h('span', { className: 'kbm-dot', 'data-state': etat === 'compatible' ? 'done' : (etat === 'juste' ? 'warning' : (etat === 'lourd' ? 'error' : 'idle')) })
        const cibleDe = (mod) => (mod.cible === undefined ? mod.id : mod.cible)
        const moteurDe = (mod) => (mod.engine === 'onnx' ? 'ONNX' : (mod.engine === 'lmstudio' ? 'LM Studio' : 'Ollama'))
        // Only a model that answers in a chat has a place in the picker.
        const discute = (mod) => mod.engine !== 'onnx' && (mod.use === undefined || mod.use === 'chat' || mod.use === 'vision')
        const etatsDe = (mod) => {
          const cible = cibleDe(mod)
          const estInstalle = mod.engine === 'lmstudio' || (mod.engine === 'onnx' ? onnxInstalles.indexOf(mod.id) >= 0 : installees.some((x) => kbMemeModele(x.id, cible)))
          // Declared in the picker but no longer on the disk: it has to be installed again. When Ollama is stopped its list is unknown, not empty.
          const perdu = mod.engine === undefined && machine !== null && machine.ollama.serveur === true && estInstalle === false
          const estBranche = perdu === false && (mod.engine === 'lmstudio' ? lmBranches : branchees).some((x) => x.id === mod.id)
          const enCours = job !== null && job.cible === cible && job.running === true
          return { estInstalle, estBranche, enCours, etat: etatDe(mod), ec: enChargeDe(mod), echec: enCours === true ? undefined : echecs[cible] }
        }
        // The one action of a model, small on its card and full size at the foot of its panel.
        const actionDe = (mod, st, grand) => {
          const taille = 'kbm-btn ' + (grand ? 'kbm-btn-md' : 'kbm-btn-sm') + ' '
          if (st.enCours === true) {
            return [
              h('div', { className: 'kml-prog', key: 'p' }, h('div', { className: 'kml-prog-fill', style: { width: (job.pct === null ? 4 : job.pct) + '%' } })),
              h('span', { className: 'kml-prog-texte', key: 't' }, job.pct === null ? m('kml.en.cours') : job.pct + ' %'),
              h('button', { className: taille + 'kbm-btn-outline', key: 'a', onClick: annuler, title: m('kml.annuler'), 'aria-label': m('kml.annuler') }, '✕'),
            ]
          }
          // Wired or not, an installed model says so in one word; the picker's own actions are in its panel.
          if (st.estBranche === true || (st.estInstalle === true && discute(mod) === false)) {
            return [h('span', { className: 'kml-ok', key: 'ok' }, m('kml.installe')),
              grand && st.estBranche === true ? h('button', { className: taille + 'kbm-btn-outline', key: 's', title: m('kml.resync.tip'), onClick: () => brancher(mod) }, Ic('refresh', 14), m('kml.resync')) : null]
          }
          if (st.estInstalle === true) return [h('button', { className: taille + 'kbm-btn-primary', key: 'b', 'data-kml': 'brancher', onClick: () => brancher(mod) }, m('kml.brancher'))]
          if (st.etat === 'lourd') return [h('button', { className: taille + 'kbm-btn-outline', key: 'd', disabled: true, title: m('kml.etat.lourd') }, m('kml.installer'))]
          return [h('button', { className: taille + (grand || mod.reco === true ? 'kbm-btn-primary' : 'kbm-btn-outline'), key: 'd', 'data-kml': 'installer', onClick: () => installer(cibleDe(mod), true) },
            Ic('download', 14), m(st.echec === undefined ? 'kml.installer' : 'kml.reessayer'), grand && mod.tailleGo !== null ? ' · ≈ ' + kbNum(mod.tailleGo, kbLocaleRead()) + ' ' + m('kml.unit.go') : null)]
        }
        const roleDe = (mod) => {
          if (typeof mod.role === 'string') return m(mod.role)
          return mod.role !== undefined ? descDe({ desc: mod.role }) : descDe(mod)
        }
        const goDe = (mod) => '≈ ' + kbNum(mod.tailleGo, kbLocaleRead()) + ' ' + m('kml.unit.go')
        const rangeeDe = (mod) => {
          const st = etatsDe(mod)
          return h('div', { className: 'kbpv-card kml-card' + (ouvert === mod.id ? ' kbpv-picked' : ''), key: moteurDe(mod) + mod.id, 'data-kml-carte': mod.id, 'data-etat': st.etat,
            onClick: (ev) => { if (ev.target.closest('button') === null) setOuvert(mod.id) } },
            h('span', { className: 'kbpv-logo kml-mod-chip', 'data-famille': mod.famille }, mod.initiale),
            h('div', { className: 'kbpv-cbody' },
              h('span', { className: 'kbpv-nm' }, h('button', { type: 'button', className: 'kbpv-link kml-nom', onClick: () => setOuvert(mod.id) }, mod.id)),
              h('span', { className: 'kml-role' }, roleDe(mod)),
              h('span', { className: 'kbpv-meta' },
                mod.reco === true ? h('span', { className: 'kbm-tag', 'data-tone': 'success' }, m('kml.reco.tag')) : null,
                h('span', { className: 'kbm-tag', 'data-tone': 'neutral', 'data-kml': 'moteur' }, moteurDe(mod)),
                idsNouveaux.has(mod.id) ? h('span', { className: 'kbm-tag', 'data-tone': 'warning' }, m('kml.scan.tag')) : null,
                kbScoreDe(mod.score) !== null && mod.use === undefined ? h('span', { className: 'kbm-tag kml-score', 'data-tone': 'neutral', 'data-kml': 'score', title: m('kml.score.badge', { n: kbScoreDe(mod.score) }) }, 'II ' + String(kbScoreDe(mod.score))) : null,
                // The size says enough when it fits; amber is tight, red too heavy, in words.
                mod.tailleGo !== null ? h('span', { className: 'kml-etat' }, goDe(mod)) : null,
                st.etat === 'juste' || st.etat === 'lourd' ? h('span', { className: 'kml-etat' }, dotDe(st.etat), etatMot(st.etat)) : null),
              st.echec === undefined ? null : h('span', { className: 'kml-mod-echec', role: 'alert', 'data-kml': 'echec', title: st.echec.brut },
                m('kml.echec.titre') + ' ' + (st.echec.cle !== null ? m(st.echec.cle) : st.echec.brut))),
            h('div', { className: 'kbpv-right kml-mod-actions' }, actionDe(mod, st, false)))
        }
        const modOuvert = ouvert === null ? undefined : cartes.concat(CATALOGUE).find((x) => x.id === ouvert)
        const panneauDe = (mod) => {
          const st = etatsDe(mod)
          const ligne = (cle, val, ton) => h('li', { key: cle }, h('span', null, m(cle)), h('b', { 'data-tone': ton }, val))
          const go = (x) => kbNum(x, kbLocaleRead()) + ' ' + m('kml.unit.go')
          return h('div', { className: 'kbpv-layer', 'data-kml': 'panneau-modele' },
            h('div', { className: 'kbpv-mask', onMouseDown: () => setOuvert(null) }),
            h('div', { className: 'kbpv-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': mod.id },
              h('header', null,
                h('span', { className: 'kbpv-dh' }, h('span', { className: 'kbpv-logo kml-mod-chip', 'data-famille': mod.famille }, mod.initiale), h('span', { className: 'kbpv-dt' }, mod.id)),
                h('button', { type: 'button', className: 'kbpv-ib', 'aria-label': m('kml.fermer'), onClick: () => setOuvert(null) }, '×')),
              h('div', { className: 'kbpv-body' },
                h('div', { className: 'kml-box' }, h('b', null, m('kml.panel.ici')), h('span', null, m('kml.panel.rien')), h('p', null, descDe(mod) + (kbScoreSansII(mod.score) !== '' ? ' · ' + kbScoreSansII(mod.score) : ''))),
                h('div', { className: 'kml-faits-bloc' }, h('span', { className: 'kml-faits-titre' }, m('kml.panel.besoin')),
                  h('ul', { className: 'kml-faits' },
                    mod.tailleGo !== null ? ligne('kml.panel.telecharge', '≈ ' + go(mod.tailleGo)) : null,
                    st.ec !== null && mod.engine !== 'onnx' ? ligne('kml.panel.memoire', '≈ ' + go(st.ec)) : null,
                    budgetGo !== null ? ligne('kml.panel.budget', '≈ ' + go(budgetGo) + ' · ' + etatMot(st.etat), st.etat) : null,
                    kbScoreDe(mod.score) !== null ? ligne('kml.panel.score', String(kbScoreDe(mod.score))) : null,
                    ligne('kml.panel.moteur', moteurDe(mod)),
                    typeof mod.licence === 'string' ? ligne('kml.panel.licence', mod.licence) : null)),
                h('div', { className: 'kml-faits-bloc' }, h('span', { className: 'kml-faits-titre' }, m('kml.sert.titre')),
                  h('span', { className: 'kml-sert', 'data-kml': 'sert' }, m(discute(mod) ? 'kml.sert.chat' : (mod.use === 'privacy' ? 'kml.sert.privacy' : 'kml.sert.autre')))),
                st.enCours === true ? h('div', { className: 'kml-detail', 'data-kml': 'detail' },
                  h('span', null, h('b', null, m('kml.detail.cmd')), ' ', h('code', null, job.cmd || '')),
                  h('span', null, h('b', null, m('kml.detail.recu')), ' ', job.octets !== null && job.octets !== undefined ? job.octets.recu + ' / ' + job.octets.total : m('kml.detail.attente')),
                  job.ligne ? h('span', { className: 'kml-detail-ligne' }, h('b', null, m('kml.detail.ligne')), ' ', h('code', null, String(job.ligne).slice(0, 160))) : null) : null,
                st.echec === undefined ? null : h('p', { className: 'kml-mod-echec', role: 'alert' }, m('kml.echec.titre') + ' ' + (st.echec.cle !== null ? m(st.echec.cle) : st.echec.brut)),
                st.estBranche === true && writable === true ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kml': 'retirer', onClick: () => { debrancher(mod.id, mod.engine === 'lmstudio'); setOuvert(null) } }, Ic('trash', 13), m('kml.retirer')) : null,
                mod.engine === 'onnx' && st.estInstalle === true ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kml': 'supprimer', onClick: () => supprimer(mod) }, Ic('trash', 13), m('kml.supprimer')) : null),
              h('footer', { className: 'kml-pied' },
                h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', onClick: () => setOuvert(null) }, m('kml.fermer')),
                actionDe(mod, st, true))))
        }

        const ollamaArrete = machine !== null && machine.ollama.present === true && machine.ollama.serveur === false
        const hfInvalide = hfResult !== null && hfResult.ok !== true
        const hfVerdict = hfResult !== null && hfResult.ok === true ? hfResult : null
        const hfHorsChamp = hfVerdict !== null && hfVerdict.enChargeGo !== null && budgetGo !== null && hfVerdict.enChargeGo > budgetGo
        const hfCours = job !== null && job.running === true && String(job.cible || '').indexOf('hf.co/') === 0

        // Drawn inside AI Providers and Models (Providers › Local): that page has the title, this screen starts with what this computer can hold.
        return h('div', { className: 'kml-root', 'data-kml': 'panneau' },
          h('div', { className: 'kml-lead' },
            h('p', { className: 'kml-soustitre', 'data-kml': 'ordinateur' },
              machine === null ? (machineErreur === null ? m('kml.detection') : '') : (ramGo === null ? (machine.chip || machine.arch) : m('kml.lead', { puce: machine.chip || machine.arch, ram: ramGo, libre: budgetGo }))),
            typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help ? h(window.__KB_HELP__.Help, { id: 'kybernos-modeles-locaux' }) : null),
          // The machine could not be measured (the helper does not answer, or the memory size is unreadable): say so, with a
          // Retry. No model is judged « too heavy » on a guess (kbEtat).
          machineErreur !== null || (machine !== null && ramGo === null)
            ? h('div', { className: 'kml-bandeau', role: 'alert', 'data-kml': 'machine-erreur' },
              h('span', null, machineErreur === 'hote' ? m('kml.machine.hote') : m('kml.machine.echec', { raison: machineErreur !== null ? machineErreur : m('kml.machine.ram') })),
              h('button', { className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kml': 'machine-reessayer', onClick: () => chargerMachine(true) }, m('kml.reessayer')))
            : null,
          erreur !== null ? h('p', { className: 'kml-erreur' }, erreur) : null,
          ollamaArrete === true ? h('p', { className: 'kml-scan-source', role: 'status' }, m('kml.ollama.arrete')) : null,
          h('div', { className: 'kml-uses', role: 'group', 'aria-label': m('kml.usage'), 'data-kml': 'usages' },
            ['tout'].concat(KML_USES).filter((u) => u === 'tout' || cartes.some((mod) => mod.use === u)).map((u) => h('button', {
              key: u, type: 'button', className: 'kbm-pill kbm-pill-interactive' + (usage === u ? ' kbm-pill-active' : ''), 'data-kml-use': u, 'aria-pressed': String(usage === u), onClick: () => setUsage(u),
            }, kbUseWord(u)))),
          h('div', { className: 'kbpv-cards kml-liste', 'data-kml': 'cartes' }, montrees.map(rangeeDe)),
          lmstudio.present === true && lmstudio.server !== true && (usage === 'tout' || usage === 'chat') ? h('p', { className: 'kml-scan-source', 'data-kml': 'lmstudio' }, m('kml.lm.arrete')) : null,
          h('button', { type: 'button', className: 'kml-fold', 'data-kml': 'plus', 'aria-expanded': String(plus), onClick: () => setPlus(!plus) },
            h('span', { className: 'kml-chev' + (plus ? ' open' : ''), 'aria-hidden': 'true' }, '›'), m('kml.plus')),
          plus === false ? null : h('div', { 'data-kml': 'plus-corps' },
          h('div', { className: 'kml-outils' },
            h('span', { className: 'kbm-in-wrap kml-recherche' },
              h('span', { className: 'kbm-in-icon' }, Ic('search', 14)),
              h('input', { className: 'kbm-in-input', type: 'search', 'data-kml': 'recherche', value: recherche, placeholder: m('kml.search'), 'aria-label': m('kml.search'),
                onChange: (e) => { setRecherche(e.target.value); setPage(1) } })),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kml': 'scan', onClick: lancerScan, disabled: scan === 'encours' },
              h('span', { className: 'kml-scan-btn' }, h('span', { className: scan === 'encours' ? 'kml-spin' : '' }, Ic('refresh', 12)), ' ', m(scan === 'encours' ? 'kml.scan.encours' : 'kml.scan.bouton')))),
          scan === 'encours' && scanEtape !== null
            ? h('p', { className: 'kml-scan-result', 'data-etape': scanEtape, role: 'status' }, m('kml.scan.etape.' + scanEtape))
            : null,
          scan === 'fini' && scanNouveaux !== null
            ? h('p', { className: 'kml-scan-result', 'data-ok': scanNouveaux.length > 0, role: 'status' },
              scanNouveaux.length > 0
                ? m('kml.scan.nouveaux', { n: String(scanNouveaux.length), ids: scanNouveaux.map((x) => x.id).join(', ') })
                : m('kml.scan.aucun'))
            : null,
          scan === 'fini' && catBilan !== null
            ? h('p', { className: 'kml-scan-result', 'data-cat': catBilan.ok === true ? catBilan.online.state : 'hote', 'data-ok': catBilan.ok === true && catBilan.nouveaux.length > 0, role: 'status' },
              (() => {
                if (catBilan.ok !== true) return m('kml.cat.hote')
                const o = catBilan.online
                const quand = dateDe(catBilan.publishedAt)
                if (o.state === 'ok' && catBilan.nouveaux.length > 0) {
                  const tiennent = catBilan.nouveaux.filter((id) => { const x = CATALOGUE.find((y) => y.id === id); return x !== undefined && (ramGo === null || x.ramMin <= ramGo) }).length
                  return m('kml.cat.nouveaux', { n: String(catBilan.nouveaux.length), date: dateDe(catBilan.depuis), ids: catBilan.nouveaux.join(', ') }) +
                    (ramGo !== null ? ' ' + m('kml.cat.tiennent', { k: String(tiennent), ram: String(ramGo) }) : '')
                }
                // A genuine list older than the one shipped here: there is simply nothing newer.
                if (o.state === 'ok' || (o.state === 'refused' && o.reason === 'older')) return m('kml.cat.aucun', { date: quand })
                if (o.state === 'offline') return m('kml.cat.horsligne', { date: quand })
                if (o.state === 'off') return m('kml.cat.off')
                if (o.state === 'refused' && o.reason === 'no-key') return m('kml.cat.nokey', { date: quand })
                return m('kml.cat.refuse', { raison: String(o.reason), date: quand })
              })())
            : null,
          // Where the list below comes from, always: a recommendation is only as good as its date.
          h('p', { className: 'kml-scan-source', 'data-source': kbCatalogueInfo.source, 'data-rev': catRev },
            kbCatalogueInfo.source === 'embarque'
              ? m('kml.cat.source.embarque')
              : m(kbCatalogueInfo.source === 'signed' ? 'kml.cat.source.signe' : 'kml.cat.source.livre', { date: dateDe(kbCatalogueInfo.publishedAt) })),
          h('div', { className: 'kml-hf-tete' },
            h('button', { className: 'kbm-btn kbm-btn-sm kbm-btn-outline', onClick: () => setHfOuvre(!hfOuvre), 'aria-expanded': hfOuvre === true },
              m('kml.hf.ouvrir'), hfOuvre === true ? ' ▲' : ' ▼')),
          hfOuvre === true
            ? h('div', { className: 'kml-hf' },
              h('p', { className: 'kml-hf-sous' }, m('kml.hf.titre')),
              h('div', { className: 'kml-hf-rangee' },
                h('span', { className: 'kbm-in-wrap kml-hf-saisie' },
                  h('span', { className: 'kbm-in-icon' }, Ic('link', 14)),
                  h('input', { id: 'kml-hf-url', className: 'kbm-in-input', type: 'url', placeholder: m('kml.hf.placeholder'), value: hfUrl,
                    onChange: (e) => setHfUrl(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') verifierHF() },
                    'aria-label': m('kml.hf.label') })),
                h('button', { className: 'kbm-btn kbm-btn-md kbm-btn-primary', disabled: hfUrl.trim() === '' || hfPhase === 'encours', onClick: verifierHF },
                  hfPhase === 'encours' ? m('kml.hf.verif.encours') : m('kml.hf.verifier'))),
              h('div', { className: 'kml-hf-ex' },
                m('kml.hf.exemple') + ' ',
                h('button', { className: 'kml-hf-ex-lien', onClick: () => { setHfUrl('https://huggingface.co/Qwen/Qwen2.5-7B-GGUF/blob/main/qwen2.5-7b-instruct-q4_k_m.gguf'); setHfPhase('idle'); setHfResult(null) } },
                  'hf.co/Qwen/Qwen2.5-7B-GGUF · Q4_K_M')),
              hfInvalide === true
                ? h('p', { className: 'kml-erreur' }, hfResult.verdict === 'lien' ? m('kml.hf.err.lien') : m('kml.hf.err.format'))
                : null,
              hfVerdict !== null
                ? h('div', { className: 'kml-hf-verdict' },
                  h('span', null, h('b', null, m('kml.hf.champ.lien')), ' hf.co/' + hfVerdict.org + '/' + hfVerdict.repo),
                  h('span', null, h('b', null, m('kml.hf.champ.format')), ' ', m('kml.hf.gguf')),
                  h('span', null, h('b', null, m('kml.hf.champ.quant')), ' ', hfVerdict.quant === null ? m('kml.etat.inconnu') : hfVerdict.quant),
                  h('span', null, h('b', null, m('kml.hf.champ.memoire')), ' ',
                    hfVerdict.poidsGo === null ? m('kml.etat.inconnu') : '≈ ' + kbNum(hfVerdict.poidsGo, kbLocaleRead()) + ' ' + m('kml.unit.go') + ' · ' + m('kml.en.charge', { go: kbNum(hfVerdict.enChargeGo, kbLocaleRead()) })),
                  h('span', null, h('b', null, m('kml.hf.champ.gpu')), ' ',
                    machine !== null && machine.platform === 'darwin' ? m('kml.hf.metal') : m('kml.hf.metal.cpu')),
                  hfHorsChamp === true
                    ? h('p', { className: 'kml-hf-avertis' }, m('kml.installer.hf.hors-champ'))
                    : null,
                  hfHorsChamp === true || hfCours === true
                    ? null
                    : h('button', { className: 'kbm-btn kbm-btn-md kbm-btn-primary', onClick: () => installer(hfVerdict.cible, true) }, Ic('download', 14), m('kml.hf.telecharger') + ' — ' + hfVerdict.cible),
                  hfCours === true
                    ? h('div', { className: 'kml-hf-cours' },
                      h('div', { className: 'kml-prog' }, h('div', { className: 'kml-prog-fill', style: { width: (job.pct === null ? 4 : job.pct) + '%' } })),
                      h('span', { className: 'kml-prog-texte' }, job.pct === null ? m('kml.en.cours') : job.pct + ' %' + (job.octets !== null ? ' · ' + job.octets.recu + ' / ' + job.octets.total : '')))
                    : null)
                : null)
            : null,
          visibles.length === 0 && lourds.length === 0 ? h('p', { className: 'kml-vide', 'data-kml': 'aucun' }, m('kml.aucun')) : null,
          h('div', { className: 'kbpv-cards kml-liste', 'data-kml': 'liste' }, pageDe.tranche.map(rangeeDe)),
          visibles.length > KML_PAGE
            ? h('div', { className: 'kml-pager', 'data-kml': 'pager' },
              h('span', { className: 'kml-pager-info' }, m('kml.page.info', { a: pageDe.debut + 1, b: pageDe.fin, n: pageDe.total })),
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kml': 'page-prev', 'aria-label': m('kml.page.prev'), title: m('kml.page.prev'), disabled: pageDe.page <= 1, onClick: () => setPage(pageDe.page - 1) }, '‹'),
              h('span', { className: 'kml-pager-num', 'data-kml': 'page-num' }, pageDe.page + ' / ' + pageDe.pages),
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kml': 'page-next', 'aria-label': m('kml.page.next'), title: m('kml.page.next'), disabled: pageDe.page >= pageDe.pages, onClick: () => setPage(pageDe.page + 1) }, '›'))
            : null,
          lourds.length > 0
            ? h('button', { type: 'button', className: 'kml-fold', 'data-kml': 'lourds-toggle', 'aria-expanded': String(lourdsOuverts), onClick: () => setLourdsOuverts(!lourdsOuverts) },
              h('span', { className: 'kml-chev' + (lourdsOuverts ? ' open' : ''), 'aria-hidden': 'true' }, '›'), m('kml.lourd.n', { n: lourds.length }))
            : null,
          lourds.length > 0 && lourdsOuverts ? h('div', { className: 'kbpv-cards kml-liste', 'data-kml': 'lourds' }, lourds.map(rangeeDe)) : null,
          branchees.length === 0 ? null : h('div', { className: 'kml-section' }, m('kml.section')),
          branchees.map((mod) => h('div', { className: 'kml-rangee', key: mod.id, 'data-kml-rangee': mod.id },
              h('span', { className: 'kbm-dot', 'data-state': 'done' }),
              h('span', { className: 'kml-rangee-init' }, String(mod.id).charAt(0).toUpperCase()),
              h('span', { className: 'kml-rangee-nom' }, mod.id),
              h('span', { className: 'kml-rangee-meta' },
                h('span', { className: 'kml-prog-texte' }, ROUTE_LOCALE + ' · Q4'),
                h(LigneContexte, { modele: mod, onContexte: (n) => majContexte(mod.id, n) }),
                h('span', { className: 'kbm-tag', 'data-tone': 'warning', title: m('kml.relance') }, '⟳'),
                writable === true
                  ? h('button', { className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', title: m('kml.retirer'), 'aria-label': m('kml.retirer.id', { id: mod.id }), onClick: () => debrancher(mod.id) }, Ic('trash', 13))
                  : null)))),
          modOuvert !== undefined ? panneauDe(modOuvert) : null)
      }

            // Wire a model that is already pulled, from outside the panel: what the first-run wizard does when its
            // download is done. Same profile as the « Wire into DSH » button (kbBuildProfile), same channel (settings.mutate).
            /** @returns {Promise<{ok:true}|{ok:false,reason:string}>} reason is a code */
      const kbConnect = async (id) => {
        const mod = CATALOGUE.find((x) => x.id === id)
        return mod === undefined ? { ok: false, reason: 'unknown_model' } : kbWire(mod, ROUTE_LOCALE)
      }
      const kbWire = async (mod, route, base) => {
        const api = kbMApi()
        if (api === null || api.settings === null) return { ok: false, reason: 'unavailable' }
        try {
          const resp = await api.settings.describe()
          if (resp === null || resp === undefined || resp.ok !== true) return { ok: false, reason: 'unavailable' }
          if (resp.value.writable !== true) return { ok: false, reason: 'readonly' }
          const namespaces = Array.isArray(resp.value.namespaces) ? resp.value.namespaces : []
          const vue = namespaces.filter((n) => n.ns === KB_NS)[0]
          if (vue === undefined) return { ok: false, reason: 'unavailable' }
          const value = vue.value && typeof vue.value === 'object' ? vue.value : {}
          const providers = value.providers && typeof value.providers === 'object' ? value.providers : {}
          const existing = providers[route] && typeof providers[route] === 'object' ? providers[route] : null
          const done = await api.settings.mutate(KB_NS, [{ op: 'set', path: ['providers', route], value: kbBuildProfile(existing, mod, base) }], typeof vue.revision === 'number' ? vue.revision : undefined)
          return done !== null && done !== undefined && done.ok === true ? { ok: true } : { ok: false, reason: 'write_refused' }
        } catch (e) { return { ok: false, reason: 'refused' } }
      }

      return {
        inject: ['remote', 'remote.settings', 'remote.llm'],
        // Pure pieces, exposed for test-client.mjs.
        __test: { kbCartes },
        apply(ctx) {
          kbCtx = ctx
          // The first-run wizard (kybernos-plugin) asks for the recommendation and connects a pulled model through this.
          ctx.effect(() => {
            const seam = {
              recommend: (ramGo) => { const r = kbRecommend(ramGo); return r === null ? null : { id: r.id, tailleGo: r.tailleGo, ramMin: r.ramMin } },
              connect: kbConnect,
              // The Ollama screen: since 2026-12-08 it is the « Local » filter of Settings › AI Providers and Models › Providers.
              Panel,
              // The page « This Computer » of AI Providers & Models (kybernos-db, screens/provs-pages.js) draws the same cards with the same words: which model fits,
              // what it is for, why an install failed or was refused, what a Hugging Face link holds.
              cards: (ramGo) => {
                const etat = (mod) => (typeof ramGo === 'number' ? kbEtat(mod, ramGo) : 'inconnu')
                const card = (mod) => ({
                  id: mod.id, target: mod.cible === undefined ? mod.id : mod.cible, use: mod.use || '', for: mod.use ? kbUseWord(mod.use) : '', engine: mod.engine === 'onnx' ? 'ONNX' : 'Ollama', gb: mod.tailleGo, reco: mod.reco === true,
                  about: typeof mod.role === 'string' ? m(mod.role) : (mod.role !== undefined ? descDe({ desc: mod.role }) : descDe(mod)), fits: etat(mod) !== 'lourd', chats: mod.engine !== 'onnx' && (mod.use === undefined || mod.use === 'chat' || mod.use === 'vision'),
                })
                return kbCartes(CATALOGUE.concat(PETITS), etat).map(card).concat(CATALOGUE.filter((mod) => mod.use === undefined).map((mod) => ({ ...card(mod), reco: false })))
              },
              // A model of this computer goes into the chat: one of the list, one read from Hugging Face, or one LM Studio holds.
              wire: (id, lmstudio) => kbWire(lmstudio === true ? { id, input: ['text'] } : (CATALOGUE.find((x) => x.id === id) || { id, input: ['text'] }), lmstudio === true ? ROUTE_LMSTUDIO : ROUTE_LOCALE, lmstudio === true ? BASE_LMSTUDIO : undefined),
              adopt: kbAdopter,
              same: kbMemeModele,
              link: parseHF,
              why: (line) => { const c = kbCauseEchec(line); return c.cle !== null ? m(c.cle) : c.brut },
              refused: (code) => { const cle = kbRefusInstall(code); return cle === null ? '' : m(cle) },
            }
            try { window.__KB_LOCAL__ = seam; window.dispatchEvent(new Event('kybernos-local:ready')) } catch (e) { /* no window */ }
            return () => { try { if (window.__KB_LOCAL__ === seam) delete window.__KB_LOCAL__ } catch (e) { /* no window */ } }
          }, 'modeles-locaux: wizard seam')
          styles.insert(KBM_CSS, '@local/kybernos-modeles-locaux')
          styles.insert(KML_CSS, '@local/kybernos-modeles-locaux')
          // No Settings section of its own since 2026-12-08: the screen is drawn by AI Providers and Models (Providers › Local),
          // through the seam above.
        },
      }
    } catch (bootError) {
      try { console.error('[kybernos-modeles-locaux] cannot load — plugin disabled, GUI preserved', bootError) } catch (e2) { /* console indisponible */ }
      return { apply() { /* plugin disabled after a load error */ } }
    }
  },
})
