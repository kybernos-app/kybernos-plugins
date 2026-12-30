// ═══════════════════════════════════════════════════════════════════════════
// @local/kybernos-models — client: « Model catalog », a custom model catalogue,
// at the foot of the Settings → Models page.
//
// What the screen does (mock-up « Model catalog — capabilities override »):
// every model of a configured route is a line (ID + display name) that unfolds
// into a « Model details » sheet: INPUT, OUTPUT, CAPABILITIES, TYPE,
// LIMITS, PRICING, METADATA. Three layers are stacked —
//
//     base    what the harness knows without consulting anything
//     remote  what models.dev answers for that id
//     ov      what the user overrides
//
// and the effective value is always `ov`, else `remote` (if synchronised),
// else `base`. The dots say where a value comes from: blue = models.dev,
// amber = override. A revert per field, « Clear N overrides » for all, and
// « Restore defaults » at the panel level.
//
// ── THE TWO LEVELS (the honest point of this screen) ───────────────────────
// The harness only accepts, PER installed model, six fields (`llm-pi-ai` →
// `providers.<route>.modelOverrides.<id>`): `name`, `contextWindow`,
// `maxTokens`, `input` (text/image), `reasoningEfforts`, `compat`. Those are
// really APPLIED: written to settings.yaml, they change the calls that
// follow, with no restart. All the other fields of the mock-up (pricing,
// type, family, knowledge, release, weights, TTS/image/video outputs, search,
// s2s, max input) have NO equivalent in the configuration: they are Kybernos
// ANNOTATIONS, kept in the plugin's file and read by the Kybernos
// views (cost, readability). Every control therefore carries a discreet
// marker: link = applied to the harness, tag = annotation.
//
// Phase 1 (this commit): the screen is complete on a FROZEN SET (`KBM.live` false) and
// writes nothing. The real wiring lives in `kbMSave` and `kbMLoad`, in a single
// place, so that the switch happens without touching the components.
// ═══════════════════════════════════════════════════════════════════════════
window.__ModuleLoader__.load({
  id: '@local/kybernos-models',
  factory(require) {
    try {
      const React = require('react')
      const h = React.createElement

      // Both views subscribe to the same pool. Only the form owns its unsent input.
      const KbPoolSection = ({ route, ro }) => {
        const [, redraw] = React.useState(0)
        const [key, setKey] = React.useState('')
        const [label, setLabel] = React.useState('')
        React.useEffect(() => {
          const off = kbsOps.poolSubscribe(() => redraw((n) => n + 1))
          void kbsOps.poolList(route)
          return off
        }, [route])
        const { rows, busy, stale, error, words } = kbsOps.poolView(route)
        const locked = ro === true || busy || stale
        return h('div', { className: 'kbpv-zone kbpv-pool', 'data-kbm': 'pool-section', 'aria-busy': busy },
          h('div', { className: 'kbpv-z' }, h('div', null, h('b', null, words.title), h('span', null, words.hint))),
          busy ? h('span', { role: 'status' }, words.loading) : null,
          error ? h('div', { className: 'kbpv-fail', role: 'alert', 'data-kbm': 'pool-msg' }, error, h('button', { type: 'button', className: 'kbm-btn', onClick: () => kbsOps.poolList(route) }, words.retry)) : null,
          h('div', { className: 'kbpv-pool-rows' }, rows.map((e) => h('div', { key: e.id, className: 'kbpv-pool-row', 'data-kbm': 'pool-key' },
            h('span', { className: 'kbpv-pool-name' }, e.label), h('span', { className: 'kbpv-pool-state' }, e.state),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', disabled: locked, 'data-kbm': 'pool-' + e.action,
              onClick: () => kbsOps.poolToggle(route, e.id, e.action) }, e.button)))),
          h('div', { className: 'kbpv-pool-add' },
            h('input', { type: 'password', className: 'kbm-in-input kbpv-in', placeholder: words.key, autoComplete: 'off', 'data-kbm': 'pool-key-input', value: key, onChange: (ev) => setKey(ev.target.value) }),
            h('input', { className: 'kbm-in-input kbpv-in', placeholder: words.name, autoComplete: 'off', 'data-kbm': 'pool-label-input', value: label, onChange: (ev) => setLabel(ev.target.value) }),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-primary', 'data-kbm': 'pool-add', disabled: locked || key.trim() === '', onClick: async () => { if (await kbsOps.poolAdd(route, key, label)) { setKey(''); setLabel('') } } }, words.add)))
      }

      // ── language: what Kybernos resolved, otherwise English ────────────────────
      // French is the French of the product (the locale id « kybernos », or any fr*); every other language, translated or not,
      // reads English. Read at CALL time, never at definition.
      let kbCtx = null
      const kbIsFr = () => {
        try {
          const l = String(window.__KB_LANG_RESOLVE__())
          return l === 'kybernos' || l.split(/[-_]/)[0] === 'fr'
        } catch (e) { return false }
      }
      // Text separator, locale-aware: French ' : ', English ': '.
      const sep = () => (kbIsFr() ? ' : ' : ': ')
      const KB_M_T = {
        'kb.models.surface.entry': { kybernos: 'Fournisseur IA et modèles', en: 'AI Providers and Models' },
        'kb.models.surface.hint': { kybernos: 'Tes fournisseurs et leurs modèles, au même endroit.', en: 'Your providers and their models, in one place.' },
        'kb.models.sub': { kybernos: 'Catalogue de modèles personnalisé — prefill models.dev, surcharge par champ.', en: 'Customized model catalog — models.dev prefill, per-field override.' },
        'kb.models.page.info': { kybernos: '{a}–{b} sur {n} modèles', en: '{a}–{b} of {n} models' },
        'kb.models.page.prev': { kybernos: 'Page précédente', en: 'Previous page' },
        'kb.models.page.next': { kybernos: 'Page suivante', en: 'Next page' },
        'kb.models.restore': { kybernos: 'Rétablir les défauts', en: 'Restore defaults' },
        'kb.prov.add': { kybernos: 'Ajouter un fournisseur', en: 'Add provider' },
        'kb.prov.add.slug': { kybernos: 'Identifiant', en: 'Identifier' },
        'kb.prov.add.fait': { kybernos: '{slug} est ajouté.', en: '{slug} was added.' },
        'kb.prov.add.deja': { kybernos: 'Déjà ajouté', en: 'Already added' },
        'kb.prov.add.tab.cat': { kybernos: 'Fournisseur du catalogue', en: 'Catalog provider' },
        'kb.prov.add.tab.perso': { kybernos: 'API personnalisée', en: 'Custom API' },
        'kb.prov.add.desc.cat': { kybernos: 'Choisis OpenAI, Anthropic, Kimi… dans le catalogue et colle ta clé API.', en: 'Pick OpenAI, Anthropic, Kimi… from the catalog and paste your API key.' },
        'kb.prov.add.desc.perso': { kybernos: 'Branche n’importe quel endpoint compatible OpenAI : ta passerelle, un serveur local, un revendeur.', en: 'Plug in any OpenAI-compatible endpoint: your gateway, a local server, a reseller.' },
        'kb.prov.add.fournisseur': { kybernos: 'Fournisseur', en: 'Provider' },
        'kb.prov.add.choisir': { kybernos: 'Choisir un fournisseur…', en: 'Choose a provider…' },
        'kb.prov.add.cle.label': { kybernos: 'Clé API', en: 'API key' },
        'kb.prov.add.cle.ph': { kybernos: 'Colle la clé (facultatif)', en: 'Paste the key (optional)' },
        'kb.prov.add.cle.note': { kybernos: 'Stockée dans un coffre privé de cet appareil, jamais dans tes réglages.', en: 'Stored in a private vault on this device, never in your settings.' },
        'kb.prov.add.cle.note.custom': { kybernos: 'Facultative : un serveur local (Ollama, LM Studio) n’en demande pas. Si tu en poses une, elle est stockée dans un coffre privé de cet appareil, jamais dans tes réglages.', en: 'Optional: a local server (Ollama, LM Studio) needs none. If you add one, it is stored in a private vault on this device, never in your settings.' },
        'kb.prov.add.cle.voir': { kybernos: 'Afficher', en: 'Show' },
        'kb.prov.add.cle.cacher': { kybernos: 'Masquer', en: 'Hide' },
        'kb.prov.add.reglages': { kybernos: 'Réglages avancés', en: 'Advanced settings' },
        'kb.prov.add.fait.cleok': { kybernos: '{slug} est ajouté et sa clé est enregistrée.', en: '{slug} was added and its key saved.' },
        'kb.prov.add.fait.cleko': { kybernos: '{slug} est ajouté, mais la clé n’a pas pu être enregistrée — pose-la via le flux natif.', en: '{slug} was added, but its key could not be saved — add it through the native flow.' },
        'kb.prov.add.sans.modeles': { kybernos: 'Le catalogue installé ne décrit pas {slug} et aucun modèle n’a répondu ({raison}) — la liste des modèles doit être déclarée à la main (bouton « Fetch models » après l’ajout, ou API personnalisée).', en: 'The installed catalog does not describe {slug} and no model answered ({raison}) — the model list must be declared by hand (“Fetch models” after adding, or Custom API).' },
        'kb.prov.add.grp.free': { kybernos: 'Modèles gratuits (quota)', en: 'Free models (quota)' },
        'kb.prov.add.grp.pop': { kybernos: 'Populaires', en: 'Popular' },
        'kb.prov.add.grp.tous': { kybernos: 'Tous les fournisseurs', en: 'All providers' },
        'kb.prov.add.resultat1': { kybernos: '1 résultat', en: '1 result' },
        'kb.prov.add.resultatsN': { kybernos: '{n} résultats', en: '{n} results' },
        'kb.prov.add.aucun': { kybernos: 'Aucun fournisseur — essaie l’onglet « API personnalisée ».', en: 'No provider — try the “Custom API” tab.' },
        'kb.prov.add.pied': { kybernos: '{n} fournisseurs · models.dev · ↑↓ pour naviguer, Entrée pour choisir', en: '{n} providers · models.dev · ↑↓ to browse, Enter to pick' },
        'kb.prov.add.url.a.completer': { kybernos: 'URL propre à ton compte — à compléter dans les réglages avancés.', en: 'Account-specific URL — complete it in advanced settings.' },
        'kb.prov.add.presets': { kybernos: 'Fournisseurs connus', en: 'Known providers' },
        'kb.prov.add.chercher': { kybernos: 'Rechercher un fournisseur…', en: 'Search a provider…' },
        'kb.prov.free': { kybernos: 'Free models · quota', en: 'Free models · quota' },
        'kb.prov.free.titre': { kybernos: 'Ce fournisseur propose des modèles gratuits sous quota — voir sa collection « free ».', en: 'This provider offers free models under quota — see its “free” collection.' },
        'kb.prov.free.lien': { kybernos: 'Voir les modèles gratuits', en: 'See free models' },
        'kb.models.details': { kybernos: 'Détails du modèle', en: 'Model details' },
        'kb.models.id': { kybernos: 'ID du modèle', en: 'Model ID' },
        'kb.models.name': { kybernos: "Nom affiché", en: 'Display name' },
        'kb.models.show': { kybernos: 'Afficher les détails de', en: 'Show details for' },
        'kb.models.hide': { kybernos: 'Masquer les détails de', en: 'Hide details for' },
        'kb.models.delete': { kybernos: 'Supprimer le modèle', en: 'Delete model' },
        'kb.models.openmd': { kybernos: 'Ouvrir models.dev', en: 'Open models.dev' },
        'kb.models.sync': { kybernos: 'Synchroniser depuis models.dev', en: 'Fetch from models.dev' },
        'kb.models.resync': { kybernos: 'Resynchroniser depuis models.dev', en: 'Re-sync from models.dev' },
        'kb.models.fetching': { kybernos: 'Récupération…', en: 'Fetching…' },
        'kb.models.clear1': { kybernos: 'Effacer la surcharge', en: 'Clear override' },
        'kb.models.clearN': { kybernos: 'Effacer {n} surcharges', en: 'Clear {n} overrides' },
        'kb.models.revert': { kybernos: 'Revenir à {v}', en: 'Revert to {v}' },
        'kb.models.clearfield': { kybernos: 'Effacer la surcharge', en: 'Clear override' },
        'kb.models.clearfield.live': { kybernos: 'Retirer la surcharge — la clé est effacée de tes réglages', en: 'Remove the override — the key is deleted from your settings' },
        'kb.models.sync.src': { kybernos: 'valeur models.dev', en: 'value from models.dev' },
        'kb.models.ov.src': { kybernos: 'surchargé par toi', en: 'overridden by you' },
        'kb.models.legend.sync': { kybernos: 'models.dev', en: 'models.dev' },
        'kb.models.legend.ov': { kybernos: 'surcharge', en: 'Override' },
        'kb.models.mark.wire': { kybernos: 'Écrit dans tes réglages — appliqué aux appels suivants', en: 'Written to your settings — applied to later calls' },
        'kb.models.mark.note': { kybernos: "Annotation Kybernos — n'affecte pas les appels de modèle", en: 'Kybernos annotation — does not affect model calls' },
        'kb.models.wire.note': { kybernos: 'Marqueur : maillon = écrit dans tes réglages (effet réel) · étiquette = annotation locale.', en: 'Marker: link = written to your settings (real effect) · tag = local annotation.' },
        'kb.models.status.loading': { kybernos: 'Recherche de {id} sur models.dev…', en: 'Looking up {id} on models.dev…' },
        'kb.models.status.matched': { kybernos: '{id} reconnu · {n} valeurs récupérées', en: 'Matched {id} · {n} values fetched' },
        'kb.models.status.kept': { kybernos: '{n} surcharge(s) conservée(s)', en: '{n} override(s) kept' },
        'kb.models.status.stale': { kybernos: 'index hors ligne (cache de plus de 6 h)', en: 'index offline (cache older than 6 h)' },
        'kb.models.status.idle': { kybernos: 'Pas encore synchronisé. La récupération préremplit capacités, limites et tarifs. Tes modifications gagnent toujours.', en: 'Not synced yet. Fetching pre-fills capabilities, limits and pricing. Your own edits always win.' },
        'kb.models.note.type': { kybernos: "models.dev n'a pas de drapeau Search : règle-le toi-même. S2S et le type de modèle se déduisent des modalités d'entrée et de sortie.", en: 'models.dev has no Search flag, so set it yourself. S2S and Model type are derived from the input and output modalities.' },
        'kb.models.sec.input': { kybernos: 'Entrée', en: 'Input' },
        'kb.models.sec.output': { kybernos: 'Sortie', en: 'Output' },
        'kb.models.sec.caps': { kybernos: 'Capacités', en: 'Capabilities' },
        'kb.models.sec.type': { kybernos: 'Type', en: 'Type' },
        'kb.models.sec.limits': { kybernos: 'Limites', en: 'Limits' },
        'kb.models.sec.pricing': { kybernos: 'Tarifs', en: 'Pricing' },
        'kb.models.sec.meta': { kybernos: 'Métadonnées', en: 'Metadata' },
        // ── notes externes (Artificial Analysis + BenchLM) ────────────────────
        'kb.models.sec.scores': { kybernos: 'Notes externes', en: 'External scores' },
        'kb.models.scores.hint': { kybernos: 'deux sources, jamais fusionnées', en: 'two sources, never merged' },
        'kb.models.scores.loading': { kybernos: 'Lecture des catalogues…', en: 'Reading the catalogues…' },
        // « in no catalogue » would be WRONG when the model is there twice
        // (AA lists « Claude 4.5 Sonnet » as Reasoning and Non-reasoning: same words,
        // two models) — the refusal to guess must read as such.
        // A BROKEN read must not read as « no score »: it is an outage
        // disguised as a result, and the user would look for the model
        // instead of the route. Two states, two sentences.
        'kb.models.scores.failed': { kybernos: 'Relevé illisible : la route des notes n’a pas répondu.', en: 'Reading failed: the scores route did not answer.' },
        'kb.models.scores.empty': { kybernos: 'Aucune note : aucun rapprochement sûr dans l’un ou l’autre catalogue.', en: 'No score: no unambiguous match in either catalogue.' },
        'kb.models.scores.intelligence': { kybernos: 'Intelligence', en: 'Intelligence' },
        'kb.models.scores.overall': { kybernos: 'Note globale', en: 'Overall' },
        'kb.models.scores.provisional': { kybernos: 'provisoire', en: 'provisional' },
        'kb.models.scores.verified': { kybernos: 'vérifiée', en: 'verified' },
        'kb.models.scores.unranked': { kybernos: 'non classé', en: 'not ranked' },
        'kb.models.scores.rank': { kybernos: 'rang {n}', en: 'rank {n}' },
        'kb.models.scores.coverage': { kybernos: '{n} épreuves · {m} classables · confiance {c}/3', en: '{n} benchmarks · {m} rankable · confidence {c}/3' },
        'kb.models.scores.method': { kybernos: 'rapproché par {m}', en: 'matched by {m}' },
        'kb.models.scores.method.slug': { kybernos: 'identifiant exact', en: 'exact id' },
        'kb.models.scores.method.nom': { kybernos: 'nom', en: 'name' },
        'kb.models.scores.method.id-court': { kybernos: 'nom court, sur identifiant', en: 'short name, on identifier' },
        'kb.models.scores.method.nom-sans-qualificatif': { kybernos: 'nom sans qualificatif', en: 'name without qualifier' },
        'kb.models.scores.method.nom-en-desordre': { kybernos: 'même mots, autre ordre', en: 'same words, other order' },
        'kb.models.scores.estimated': { kybernos: 'estimée', en: 'estimated' },
        'kb.models.scores.old': { kybernos: 'périmé', en: 'stale' },
        'kb.models.scores.note': {
          kybernos: 'Deux provenances, jamais fusionnées : les indices « coding » et « agentic » d’Artificial Analysis et de BenchLM ne mesurent pas la même chose (sur MiMo-V2.5-Pro, 21,3 contre 58,9 d’agentic — les deux chiffres sont vrais). Les valeurs viennent des pages publiques, pas de l’API ; l’API payante ajouterait les scores par épreuve.',
          en: 'Two provenances, never merged: the “coding” and “agentic” indices from Artificial Analysis and BenchLM do not measure the same thing (on MiMo-V2.5-Pro, 21.3 vs 58.9 agentic — both numbers are true). Values come from the public pages, not the API; the paid API would add per-benchmark scores.',
        },
        'kb.models.scores.price': { kybernos: '{a} $ entrée · {b} $ sortie, par million de jetons', en: '{a} $ in · {b} $ out, per million tokens' },
        'kb.models.scores.tok': { kybernos: '{n} jetons/s', en: '{n} tokens/s' },
        'kb.models.scores.ttft': { kybernos: '1ᵉʳ jeton {n} s', en: 'first token {n} s' },
        'kb.models.scores.reload': { kybernos: 'Relire', en: 'Re-read' },
        'kb.models.scores.reload.all': { kybernos: 'Relever les catalogues', en: 'Refresh catalogues' },
        'kb.models.scores.refreshing': { kybernos: 'Relevé en cours…', en: 'Refreshing…' },
        // The Score column, the filter and the sort need a snapshot: a fresh install has none until the person asks for it (V-37).
        'kb.models.scores.load': { kybernos: 'Charger les notes des modèles', en: 'Load model scores' },
        'kb.models.scores.loadHint': { kybernos: 'Lit des données publiques (Artificial Analysis, BenchLM et Epoch AI), au plus une fois par jour. Rien n’est lu avant ton clic.', en: 'Reads public data (Artificial Analysis, BenchLM and Epoch AI), at most once a day. Nothing is read before you click.' },
        'kb.models.scores.stale': { kybernos: 'relevé du {d}', en: 'read on {d}' },
        'kb.models.cat.agentic': { kybernos: 'Agentique', en: 'Agentic' },
        'kb.models.cat.coding': { kybernos: 'Code', en: 'Coding' },
        'kb.models.cat.reasoning': { kybernos: 'Raisonnement', en: 'Reasoning' },
        'kb.models.cat.knowledge': { kybernos: 'Connaissances', en: 'Knowledge' },
        'kb.models.cat.multimodalGrounded': { kybernos: 'Multimodal', en: 'Multimodal' },
        'kb.models.cat.multilingual': { kybernos: 'Multilingue', en: 'Multilingual' },
        'kb.models.cat.instructionFollowing': { kybernos: 'Consignes', en: 'Instruction following' },
        'kb.models.cat.math': { kybernos: 'Mathématiques', en: 'Math' },
        'kb.models.cat.external': { kybernos: 'Externe', en: 'External' },
        'kb.models.pricing.unit': { kybernos: 'USD / 1M tokens', en: 'USD / 1M tokens' },
        'kb.models.usd': { kybernos: 'USD', en: 'USD' },
        'kb.models.empty': { kybernos: 'Aucun modèle à afficher pour l\'instant — ajoute-en un, ou configure une route dans Models.', en: 'No model to show yet — add one, or configure a route in Models.' },
        // field labels
        'kb.models.f.textIn': { kybernos: 'Texte entrant', en: 'Text In' },
        'kb.models.f.vision': { kybernos: 'Vision', en: 'Vision' },
        'kb.models.f.video': { kybernos: 'Vidéo', en: 'Video' },
        'kb.models.f.audioIn': { kybernos: 'Audio entrant', en: 'Audio In' },
        'kb.models.f.textOut': { kybernos: 'Texte sortant', en: 'Text Out' },
        'kb.models.f.tts': { kybernos: 'Synthèse vocale', en: 'TTS' },
        'kb.models.f.imageGen': { kybernos: 'Génération d\'images', en: 'Image Gen' },
        'kb.models.f.videoGen': { kybernos: 'Génération de vidéos', en: 'Video Gen' },
        'kb.models.f.tools': { kybernos: 'Outils', en: 'Tools' },
        'kb.models.f.search': { kybernos: 'Recherche', en: 'Search' },
        'kb.models.f.s2s': { kybernos: 'Speech to speech', en: 'S2S' },
        'kb.models.f.reasoning': { kybernos: 'Raisonnement', en: 'Reasoning' },
        'kb.models.f.structured': { kybernos: 'Sortie structurée', en: 'Structured output' },
        'kb.models.f.temperature': { kybernos: 'Température', en: 'Temperature' },
        'kb.models.f.context': { kybernos: 'Fenêtre de contexte', en: 'Context window' },
        'kb.models.f.inputLimit': { kybernos: 'Entrée maximale', en: 'Max input' },
        'kb.models.f.outputLimit': { kybernos: 'Sortie maximale', en: 'Max output' },
        'kb.models.f.costIn': { kybernos: 'Entrée', en: 'Input' },
        'kb.models.f.costOut': { kybernos: 'Sortie', en: 'Output' },
        'kb.models.f.cacheRead': { kybernos: 'Lecture de cache', en: 'Cache read' },
        'kb.models.f.cacheWrite': { kybernos: 'Écriture de cache', en: 'Cache write' },
        'kb.models.f.family': { kybernos: 'Famille', en: 'Family' },
        'kb.models.f.knowledge': { kybernos: 'Connaissances arrêtées à', en: 'Knowledge cutoff' },
        'kb.models.f.release': { kybernos: 'Date de sortie', en: 'Release date' },
        'kb.models.f.weights': { kybernos: 'Poids', en: 'Weights' },
        'kb.fk.title': { kybernos: 'Gratuit avec ta propre clé', en: 'Free with your own key' },
        'kb.big.providers': { kybernos: 'Fournisseurs', en: 'Providers' },
        'kb.big.providers.sub': { kybernos: '{n} fournisseurs', en: '{n} providers' },
        'kb.big.models': { kybernos: 'Modèles', en: 'Models' },
        'kb.big.models.sub': { kybernos: '{n} modèles', en: '{n} models' },
        'kb.use.aria': { kybernos: 'À quoi il sert', en: 'What it is for' },
        'kb.use.any': { kybernos: 'Tout', en: 'All' },
        'kb.use.text': { kybernos: 'Texte et code', en: 'Text and code' },
        'kb.use.voice': { kybernos: 'Voix', en: 'Voice' },
        'kb.use.face': { kybernos: 'Visage', en: 'Face' },
        'kb.use.line': { kybernos: 'Ligne téléphonique', en: 'Phone line' },
        'kb.use.media': { kybernos: 'Image et vidéo', en: 'Image and video' },
        'kb.use.calls': { kybernos: 'Voix, visage et ligne téléphonique', en: 'Voice, face and phone line' },
        'kb.use.off.local': { kybernos: 'Seuls le texte et le code tournent sur cet ordinateur pour l’instant', en: 'Only text and code runs on this computer today' },
        'kb.use.off.tier': { kybernos: 'Rien de ce genre pour cet usage pour l’instant', en: 'Nothing of this kind for this use yet' },
        'kb.tier.off': { kybernos: 'Rien de ce genre pour cet usage pour l’instant', en: 'Nothing of this kind for this use yet' },
        'kb.tier.aria': { kybernos: 'Quel genre', en: 'Which kind' },
        'kb.models.filter.tier': { kybernos: 'Genre', en: 'Kind' },
        'kb.tier.all': { kybernos: 'Tout', en: 'All' },
        'kb.tier.premium': { kybernos: 'Premium', en: 'Premium' },
        'kb.tier.free': { kybernos: 'Gratuit', en: 'Free' },
        'kb.tier.local': { kybernos: 'Local', en: 'Local' },
        'kb.media.lead': { kybernos: 'Les modèles d’image et de vidéo viennent de Kybernos Cloud : Kaby s’en sert quand tu demandes une image ou une vidéo, sans clé à coller.', en: 'Image and video models come from Kybernos Cloud: Kaby uses them when you ask for a picture or a video, with no key to paste.' },
        'kb.local.none': { kybernos: 'Le module Ollama n’est pas activé : active « Modèles locaux Ollama » dans Kybernos Suite.', en: 'The Ollama module is not switched on: switch on « Ollama local models » in Kybernos Suite.' },
        'kb.use.none': { kybernos: 'Rien ici avec ces filtres.', en: 'Nothing here with these filters.' },
        'kb.fk.lead': { kybernos: 'Ces fournisseurs offrent des modèles gratuits à toute personne qui crée un compte chez eux. La clé est la tienne, ses quotas aussi : rien ne passe par un compte Kybernos.', en: 'These providers give free models to anyone who makes an account with them. The key is yours, and so are its quotas: nothing goes through a Kybernos account.' },
        'kb.fk.step1': { kybernos: 'Crée ta clé gratuite chez {nom}', en: 'Make your free key at {nom}' },
        'kb.fk.key.aria': { kybernos: 'Clé API {nom}', en: '{nom} API key' },
        'kb.fk.busy': { kybernos: 'Connexion…', en: 'Connecting…' },
        'kb.fk.again': { kybernos: 'Changer la clé ou mettre à jour la liste', en: 'Change the key or refresh the list' },
        'kb.fk.add': { kybernos: 'Ajouter', en: 'Add' },
        'kb.fk.addname': { kybernos: 'Ajouter {nom}', en: 'Add {nom}' },
        'kb.fk.nokey': { kybernos: 'Pas encore de clé', en: 'No key yet' },
        'kb.fk.tier': { kybernos: 'Offre gratuite', en: 'Free tier' },
        'kb.fk.keylabel': { kybernos: 'Clé API', en: 'API key' },
        'kb.fk.key.ph2': { kybernos: 'Colle ta clé {nom}', en: 'Paste your {nom} key' },
        'kb.fk.step2b': { kybernos: 'Colle-la ci-dessous : ses modèles gratuits sont trouvés, cochés et essayés pour toi.', en: 'Paste it below: its free models are found, ticked and tried for you.' },
        'kb.fk.step3b': { kybernos: 'Colle la clé : ses modèles gratuits sont trouvés et listés ici.', en: 'Paste the key: its free models are found and listed here.' },
        'kb.fk.done': { kybernos: '{n} modèles gratuits ajoutés.', en: '{n} free models added.' },
        'kb.fk.proof.ok': { kybernos: 'Clé vérifiée : {model} a répondu.', en: 'Key checked: {model} answered.' },
        'kb.fk.proof.busy': { kybernos: 'Clé enregistrée ; {model} est occupé pour l’instant (quota), réessaie dans une minute.', en: 'Key saved; {model} is busy right now (quota), try again in a minute.' },
        'kb.fk.proof.key': { kybernos: 'Clé enregistrée, mais le fournisseur l’a refusée à l’essai de {model} : vérifie-la.', en: 'Key saved, but the provider refused it when trying {model}: check it.' },
        'kb.fk.proof.fail': { kybernos: 'Clé enregistrée, mais {model} n’a pas répondu à l’essai.', en: 'Key saved, but {model} did not answer the test.' },
        'kb.fk.proof.unknown': { kybernos: 'Clé enregistrée ; l’essai de {model} n’a pas pu se faire.', en: 'Key saved; {model} could not be tried.' },
        'kb.fk.err.nokey': { kybernos: 'Colle d’abord ta clé.', en: 'Paste your key first.' },
        'kb.fk.openrouter.quota': { kybernos: 'Environ 25 modèles gratuits · 50 requêtes par jour (1 000 après 10 $ de crédit)', en: 'About 25 free models · 50 requests a day (1,000 after $10 of credit)' },
        'kb.fk.openrouter.note': { kybernos: 'Certains modèles gratuits peuvent garder tes messages pour s’entraîner : évite les données sensibles.', en: 'Some free models may keep your messages for training: avoid sensitive data.' },
        'kb.fk.groq.quota': { kybernos: 'Tous ses modèles · environ 30 requêtes par minute et 1 000 par jour', en: 'All its models · about 30 requests a minute and 1,000 a day' },
        'kb.fk.groq.note': { kybernos: 'Très rapide. Groq n’entraîne pas ses modèles sur tes messages.', en: 'Very fast. Groq does not train on your messages.' },
        'kb.fk.kilo.quota': { kybernos: 'Ses modèles « :free » · limites non publiées', en: 'Its « :free » models · limits not published' },
        'kb.fk.kilo.note': { kybernos: 'Passerelle qui renvoie vers d’autres fournisseurs : les modèles gratuits peuvent garder tes messages.', en: 'A gateway to other providers: free models may keep your messages.' },
        'kb.fk.nvidia.quota': { kybernos: 'Une quarantaine de modèles ouverts · crédits d’essai', en: 'About forty open models · trial credits' },
        'kb.fk.nvidia.note': { kybernos: 'Offre d’essai réservée aux tests, pas à un usage en production.', en: 'A trial offer for testing only, not for production use.' },
        'kb.fk.zai.quota': { kybernos: 'GLM Flash (4.5, 4.7, 4.6V) gratuits · limites non publiées', en: 'GLM Flash (4.5, 4.7, 4.6V) free · limits not published' },
        'kb.fk.zai.note': { kybernos: 'Le fabricant des modèles GLM. Tes messages ne servent pas à l’entraînement sans ton accord.', en: 'The maker of the GLM models. Your messages are not used for training without your consent.' },
        'kb.fk.requesty.quota': { kybernos: 'Ses modèles à 0 $ · 200 requêtes par jour', en: 'Its $0 models · 200 requests a day' },
        'kb.fk.requesty.note': { kybernos: 'Routeur britannique ; certains modèles gratuits peuvent garder tes messages pour s’entraîner.', en: 'A UK router; some free models may keep your messages for training.' },
        'kb.fk.cohere.quota': { kybernos: 'Clé d’essai · 1 000 appels par mois', en: 'Trial key · 1,000 calls a month' },
        'kb.fk.cohere.note': { kybernos: 'Clé d’essai réservée aux tests personnels, pas à un usage commercial.', en: 'A trial key for personal testing, not for commercial use.' },
        'kb.fk.sea-lion.quota': { kybernos: 'Clé d’essai · 10 requêtes par minute', en: 'Trial key · 10 requests a minute' },
        'kb.fk.sea-lion.note': { kybernos: 'Modèles d’AI Singapore, forts en langues d’Asie du Sud-Est ; tes messages peuvent servir à les améliorer.', en: 'AI Singapore’s models, strong in South-East Asian languages; your messages may be used to improve them.' },
        'kb.fk.google.quota': { kybernos: 'Gemini Flash et Gemma · quotas par jour et par minute', en: 'Gemini Flash and Gemma · daily and per-minute quotas' },
        'kb.fk.google.note': { kybernos: 'Attention : Google n’autorise pas son offre gratuite pour une app utilisée dans l’UE, au Royaume-Uni ou en Suisse (l’offre payante, oui). Les messages gratuits peuvent être lus par Google pour améliorer ses modèles.', en: 'Note: Google does not allow its free tier for an app used in the EU, the UK or Switzerland (the paid tier is fine). Free-tier messages may be read by Google to improve its models.' },
        'kb.fk.err.none': { kybernos: '{nom} ne liste aucun modèle gratuit pour cette clé.', en: '{nom} lists no free model for this key.' },
        'kb.keys.none': { kybernos: 'Le module Appels n’est pas activé : il n’y a pas d’autre clé à régler ici.', en: 'The Calls module is not switched on: there is no other key to set here.' },
        'kb.ds.ctx': { kybernos: 'Fenêtre de contexte', en: 'Context window' },
        'kb.ds.max': { kybernos: 'Tokens de sortie max', en: 'Max output tokens' },
        'kb.ds.image': { kybernos: 'Images en entrée', en: 'Image input' },
        'kb.ds.url.hint': { kybernos: 'Laisser vide pour le point d’accès officiel de DeepSeek.', en: 'Leave empty for DeepSeek’s official endpoint.' },
        'kb.ds.account.note': { kybernos: 'Ce fournisseur se connecte avec ton compte DeepSeek : pas de clé ici, seulement le catalogue de modèles.', en: 'This provider signs in with your DeepSeek account: no key here, only the model catalog.' },
        'kb.ds.err.row': { kybernos: 'Modèle {n} : {why}', en: 'Model {n}: {why}' },
        'kb.ds.err.id': { kybernos: 'l’identifiant est requis', en: 'the model ID is required' },
        'kb.ds.err.dup': { kybernos: 'identifiant en double', en: 'duplicate model ID' },
        'kb.ds.err.name': { kybernos: 'le nom ne peut pas être vide', en: 'the display name cannot be empty' },
        'kb.ds.err.ctx': { kybernos: 'la fenêtre de contexte doit être un nombre positif (131072, 256K, 1M)', en: 'the context window must be a positive count (131072, 256K, 1M)' },
        'kb.ds.err.max': { kybernos: 'les tokens de sortie doivent être un nombre positif (8192, 64K, 1M)', en: 'max output tokens must be a positive count (8192, 64K, 1M)' },
        'kb.fetch.btn': { kybernos: 'Récupérer les modèles disponibles', en: 'Fetch available models' },
        // The check DSH does not make: a model declared in a local route that the server never pulled is accepted at selection,
        // then every turn fails on the provider's own 404. Said here, before the turn, and never confused with « server off ».
        'kb.decl.missing': { kybernos: '{n} modèle(s) déclaré(s) ne sont pas installés sur le serveur local — {liste}', en: '{n} declared model(s) are not installed on the local server — {list}' },
        'kb.decl.recheck': { kybernos: 'Vérifier à nouveau', en: 'Check again' },
        'kb.acc.title': { kybernos: '{n} modèles de plus sont disponibles avec ton accord', en: '{n} more models are available once you agree' },
        'kb.acc.s': { kybernos: 'Surtout des modèles d’image et de vidéo (Flux, Recraft, Seedream…). Leur fournisseur peut garder une trace de tes demandes : c’est ce que tu acceptes ici. Dire oui ne coûte rien ; chaque utilisation est payée sur ton budget IA, comme les autres.', en: 'Mostly picture and video models (Flux, Recraft, Seedream…). Their provider may keep a record of your requests: that is what you accept here. Saying yes costs nothing; each use is paid from your AI budget, like the others.' },
        'kb.acc.details': { kybernos: 'Ce que tu acceptes', en: 'What you accept' },
        'kb.acc.ack': { kybernos: 'J’accepte, pour cet espace de travail', en: 'I agree, for this workspace' },
        'kb.acc.go': { kybernos: 'Accepter', en: 'Accept' },
        'kb.acc.done': { kybernos: 'Accepté : ces modèles sont utilisables, par toi et par Kaby.', en: 'Accepted: these models can be used, by you and by Kaby.' },
        'kb.acc.fail': { kybernos: 'Ton accord n’a pas pu être enregistré', en: 'Your agreement could not be recorded' },
        'kb.decl.off': { kybernos: 'Les modèles de cet ordinateur ne répondent pas ({route}) : vérifie que son programme est ouvert.', en: 'The models of this computer do not answer ({route}): check that their program is open.' },
        'kb.fetch.busy': { kybernos: 'Interrogation du fournisseur…', en: 'Asking the provider…' },
        'kb.fetch.needsurl': { kybernos: 'Renseigne d’abord l’URL de base, puis récupère.', en: 'Enter the base URL first, then fetch.' },
        'kb.fetch.empty': { kybernos: 'Le fournisseur n’a listé aucun modèle. Ajoute-les à la main.', en: 'The provider listed no models. Add them by hand.' },
        'kb.fetch.unavailable': { kybernos: 'Cette version de Kybernos ne sait pas interroger un fournisseur.', en: 'This Kybernos version cannot ask a provider for its models.' },
        'kb.fetch.timeout': { kybernos: 'Le fournisseur n’a pas répondu à temps.', en: 'The provider did not answer in time.' },
        'kb.fetch.err': { kybernos: 'Récupération impossible : {raison}', en: 'Could not fetch: {raison}' },
        'kb.fetch.src.live': { kybernos: 'Liste en direct de {host}.', en: 'Live list from {host}.' },
        'kb.fetch.src.catalog': { kybernos: 'Liste en direct indisponible ({raison}). Voici les modèles livrés avec Kybernos pour ce fournisseur, peut-être périmés.', en: 'Live list unavailable ({raison}). These are the models Kybernos ships for this provider, possibly out of date.' },
        'kb.fetch.why.key': { kybernos: 'le fournisseur refuse la clé (HTTP {status})', en: 'the provider refused the key (HTTP {status})' },
        'kb.fetch.why.refused': { kybernos: 'le fournisseur a répondu HTTP {status}{detail}', en: 'the provider answered HTTP {status}{detail}' },
        'kb.fetch.why.unreachable': { kybernos: 'le fournisseur est injoignable', en: 'the provider could not be reached' },
        'kb.fetch.why.bad': { kybernos: 'sa réponse n’est pas une liste de modèles', en: 'its answer is not a model list' },
        'kb.fetch.why.big': { kybernos: 'sa réponse est trop volumineuse', en: 'its answer is too large' },
        'kb.fetch.why.host': { kybernos: 'ce Kybernos ne sait pas encore lire la liste en direct (relance-le)', en: 'this Kybernos cannot read the live list yet (restart it)' },
        'kb.fetch.why.noaddr': { kybernos: 'aucune adresse connue pour ce fournisseur', en: 'no address is known for this provider' },
        'kb.pv.err.nobase': { kybernos: 'L’adresse de ce fournisseur est inconnue : renseigne l’« URL de base » dans « Paramètres personnalisés », puis réessaie.', en: 'This provider’s address is unknown: set the Base URL under Customized settings, then try again.' },
        'kb.pv.saved.custom': { kybernos: 'Appliqué. {n} modèle(s) personnalisé(s) ajouté(s) à {slug}.', en: 'Applied. {n} custom model(s) added to {slug}.' },
        'kb.pv.saved.custom.guess': { kybernos: ' Le protocole n’a pas pu être confirmé auprès du fournisseur : OpenAI Chat par défaut.', en: ' Kybernos could not confirm the protocol with the provider: OpenAI Chat by default.' },
        'kb.pv.custom.title': { kybernos: 'Modèles personnalisés', en: 'Custom models' },
        'kb.pv.custom.hint': { kybernos: 'Hors du catalogue de Kybernos : ils vivent dans une route à part de ce fournisseur, avec leur propre protocole, et se comptent avec lui.', en: 'Outside Kybernos’s catalog: they live in a route of their own for this provider, with their own protocol, and count with it.' },
        'kb.pv.custom.remove': { kybernos: 'Retirer {id}', en: 'Remove {id}' },
        'kb.models.custom.tag': { kybernos: 'perso', en: 'custom' },
        'kb.fetch.undescribed': { kybernos: 'Hors du catalogue de Kybernos', en: 'Not in Kybernos’s catalog' },
        'kb.fetch.undescribed.note': { kybernos: '{n} modèle(s) ne sont pas dans le catalogue de Kybernos : ils sont ajoutés comme modèles personnalisés de ce fournisseur, et Kybernos cherche le protocole qu’ils parlent.', en: '{n} model(s) are not in Kybernos’s catalog: they are added as custom models of this provider, and Kybernos finds the protocol they speak.' },
        'kb.fetch.title': { kybernos: 'Choisir les modèles à ajouter', en: 'Choose models to add' },
        'kb.fetch.desc': { kybernos: 'Voici les modèles que ce fournisseur propose. Coche ceux à ajouter.', en: 'These are the models this provider has available. Choose the ones to add.' },
        'kb.fetch.replaces': { kybernos: 'La liste que tu gardes remplace celle de {slug} : les modèles non cochés ne seront plus proposés. « Rétablir les modèles par défaut » ramène la liste d’origine.', en: 'The list you keep replaces {slug}’s built-in one: models you leave unchecked will no longer be offered. “Restore default models” brings the built-in list back.' },
        'kb.fetch.search': { kybernos: 'Rechercher un modèle', en: 'Search models' },
        'kb.fetch.all': { kybernos: 'Tout cocher', en: 'Select all' },
        'kb.fetch.none': { kybernos: 'Tout décocher', en: 'Deselect all' },
        'kb.fetch.nomatch': { kybernos: 'Aucun modèle ne correspond.', en: 'No matching models.' },
        'kb.fetch.known': { kybernos: 'Déjà ajouté', en: 'Already added' },
        'kb.fetch.count': { kybernos: '{n} sur {total} cochés', en: '{n} of {total} selected' },
        'kb.fetch.adopt': { kybernos: 'Ajouter la sélection', en: 'Add selected' },
        'kb.fetch.restore': { kybernos: 'Rétablir les modèles par défaut', en: 'Restore default models' },
        'kb.fetch.refresh': { kybernos: 'Actualiser les modèles', en: 'Refresh models' },
        'kb.fetch.refresh.busy': { kybernos: 'Actualisation…', en: 'Refreshing…' },
        'kb.fetch.refresh.done': { kybernos: '{n} nouveau(x) modèle(s) ajouté(s) : {ids}', en: '{n} new model(s) added: {ids}' },
        'kb.fetch.refresh.renamed': { kybernos: '{n} modèle(s) renommé(s) : {ids}', en: '{n} model(s) renamed: {ids}' },
        'kb.fetch.refresh.none': { kybernos: 'Aucun nouveau modèle : la liste est à jour.', en: 'No new models: the list is up to date.' },
        'kb.fetch.refresh.err': { kybernos: 'Actualisation impossible : {raison}', en: 'Could not refresh: {raison}' },
        'kb.fetch.restored': { kybernos: 'Les modèles par défaut reviendront quand tu appliqueras.', en: 'The built-in models come back when you apply.' },
        'kb.health.aria': { kybernos: 'Santé des modèles', en: 'Model health' },
        'kb.health.chip.one': { kybernos: '1 modèle ne répond pas', en: '1 model not answering' },
        'kb.health.chip.many': { kybernos: '{n} modèles ne répondent pas', en: '{n} models not answering' },
        'kb.health.chip.all': { kybernos: 'Aucun modèle ne répond', en: 'No model is answering' },
        'kb.health.title.one': { kybernos: '1 modèle sur {total} ne répond plus', en: '1 of {total} models is not answering' },
        'kb.health.title.many': { kybernos: '{n} modèles sur {total} ne répondent plus', en: '{n} of {total} models are not answering' },
        'kb.health.title.all': { kybernos: 'Aucun modèle configuré ne répond', en: 'No configured model is answering' },
        'kb.health.all.detail': { kybernos: 'Rien n’a répondu sur les {total} modèles vérifiés — la panne ressemble à la connexion ou aux clés API, pas à un modèle.', en: 'Nothing answered across {total} checked models — this looks like the connection or the API keys, not one model.' },
        'kb.health.impact': { kybernos: 'Les fonctions qui les emploient ne tourneront pas tant qu’ils ne répondent pas. Change de modèle, ou corrige leurs clés API.', en: 'Features that use them cannot run until they answer. Change the model, or fix their API keys.' },
        'kb.health.cause.key': { kybernos: 'inaccessible avec la clé actuelle', en: 'not accessible with the current key' },
        'kb.health.cause.gone': { kybernos: 'disparu chez le fournisseur', en: 'gone from the provider' },
        'kb.health.cause.refused': { kybernos: 'refusé par le fournisseur', en: 'refused by the provider' },
        'kb.health.cause.text': { kybernos: 'ne prend pas de requête texte', en: 'unable to take a text request' },
        'kb.health.cause.silent': { kybernos: 'muet (aucune réponse)', en: 'silent (no answer)' },
        'kb.health.cause.other': { kybernos: 'échec pour une autre raison', en: 'fails for another reason' },
        'kb.health.more': { kybernos: '+ {n} autres', en: '+ {n} more' },
        'kb.health.fixkey': { kybernos: 'Vérifier la clé', en: 'Check key' },
        'kb.health.fixkey.t': { kybernos: 'Ouvrir {slug} pour changer sa clé API', en: 'Open {slug} to change its API key' },
        'kb.health.recheck': { kybernos: 'Revérifier', en: 'Recheck' },
        'kb.health.checking': { kybernos: 'Vérification…', en: 'Checking…' },
        'kb.health.show': { kybernos: 'Afficher les indisponibles ({n})', en: 'Show unavailable ({n})' },
        'kb.health.why.cloud': { kybernos: 'Hors de ta formule Kybernos, ou compte non connecté', en: 'Not in your Kybernos plan, or account not connected' },
        'kb.health.why.free': { kybernos: 'Refusé : n’est peut-être plus gratuit, ou quota épuisé', en: 'Refused: may no longer be free, or quota used up' },
        'kb.health.why.key': { kybernos: 'Clé refusée, ou ta formule ici n’inclut pas ce modèle', en: 'Key refused, or your plan here does not include this model' },
        'kb.health.why.gone': { kybernos: 'Le fournisseur ne propose plus ce modèle', en: 'The provider no longer offers this model' },
        'kb.health.why.refused': { kybernos: 'Le fournisseur a refusé la requête (réglages du modèle invalides)', en: 'The provider refused the request (invalid model settings)' },
        'kb.health.why.text': { kybernos: 'Ne prend pas de message texte (modèle d’image, d’audio ou autre)', en: 'Cannot take a text message (an image, audio or other kind of model)' },
        'kb.health.why.silent': { kybernos: 'Pas de réponse dans le délai', en: 'No answer in time' },
        'kb.health.why.other': { kybernos: 'Échec pour une autre raison', en: 'Fails for another reason' },
        'kb.health.hidden': { kybernos: '{n} modèles indisponibles sont masqués', en: '{n} unavailable models are hidden' },
        'kb.health.hidden.one': { kybernos: '1 modèle indisponible est masqué', en: '1 unavailable model is hidden' },
        'kb.health.showdown': { kybernos: 'Afficher les indisponibles ({n})', en: 'Show unavailable ({n})' },
        'kb.health.hidedown': { kybernos: 'Masquer les indisponibles', en: 'Hide unavailable' },
        'kb.health.rowwhy': { kybernos: 'Indisponible : {why}', en: 'Unavailable: {why}' },
        'kb.health.hide': { kybernos: 'Masquer 1 h', en: 'Hide for 1 hour' },
        'kb.models.statut.down': { kybernos: 'Ne répondent pas', en: 'Not answering' },
        'kb.models.prov.empty': { kybernos: 'Aucun fournisseur exposé pour le moment.', en: 'No provider exposed yet.' },
        'kb.models.prov.model1': { kybernos: 'modèle', en: 'model' },
        'kb.models.prov.modelN': { kybernos: 'modèles', en: 'models' },
        'kb.prov.off.badge': { kybernos: 'Désactivé', en: 'Disabled' },
        'kb.prov.off.disable': { kybernos: 'Désactiver {slug}', en: 'Disable {slug}' },
        'kb.prov.off.enable': { kybernos: 'Réactiver {slug}', en: 'Enable {slug}' },
        'kb.prov.off.locked': { kybernos: 'Défini par le profil : ne peut pas être désactivé ici.', en: 'Defined by the profile: it cannot be disabled here.' },
        'kb.prov.off.managed': { kybernos: 'Géré par Kybernos Cloud : déconnecte le compte pour le retirer.', en: 'Managed by Kybernos Cloud: disconnect the account to remove it.' },
        'kb.prov.off.dlg.title': { kybernos: 'Désactiver {slug} ?', en: 'Disable {slug}?' },
        'kb.prov.off.dlg.body': { kybernos: 'Les sessions qui utilisent un modèle de {slug} ne pourront plus l’appeler. Le réactiver rétablit tout à l’identique : clé, modèles et réglages.', en: 'Sessions that use a {slug} model will no longer be able to call it. Enabling it again restores everything as it was: key, models and settings.' },
        // The built-in adapters are engine plugin rows, not llm-pi-ai providers: switching one off removes the row from DSH itself.
        'kb.prov.off.dlg.body.ds': { kybernos: 'Les sessions qui utilisent un modèle de {slug} ne pourront plus l’appeler : la ligne du fournisseur est désactivée dans Kybernos. La réactiver rétablit tout à l’identique, clé et modèles compris.', en: 'Sessions that use a {slug} model will no longer be able to call it: the provider row is switched off inside Kybernos. Switching it back on restores everything as it was, key and models included.' },
        'kb.prov.off.dlg.ok': { kybernos: 'Désactiver', en: 'Disable' },
        'kb.prov.off.dlg.cancel': { kybernos: 'Annuler', en: 'Cancel' },
        'kb.prov.off.err': { kybernos: 'Impossible de désactiver {slug} : {raison}', en: 'Could not disable {slug}: {raison}' },
        'kb.prov.on.err': { kybernos: 'Impossible de réactiver {slug} : {raison}', en: 'Could not enable {slug}: {raison}' },
        'kb.nat.open': { kybernos: 'Ouvrir la page native de Kybernos', en: 'Open Kybernos’s native Models page' },
        'kb.nat.note.t': { kybernos: 'Page native de Kybernos', en: 'Kybernos’s native page' },
        'kb.nat.note.b': { kybernos: 'Tout ce qui se fait ici se fait aussi dans « Fournisseur IA et modèles », avec plus de détails. Les deux pages lisent et écrivent les mêmes réglages : elles restent synchronisées.', en: 'Everything done here can also be done in “AI Providers and Models”, with more detail. Both pages read and write the same settings, so they stay in sync.' },
        'kb.nat.back': { kybernos: 'Ouvrir Fournisseur IA et modèles', en: 'Open AI Providers and Models' },
        'kb.nat.hide': { kybernos: 'Masquer la page native du menu des Réglages', en: 'Hide Kybernos’s native page from the Settings menu' },
        'kb.nat.show': { kybernos: 'Afficher cette page dans le menu des Réglages', en: 'Show this page in the Settings menu' },
        'kb.nat.crash.t': { kybernos: 'Cette page n’a pas pu s’afficher.', en: 'This page could not be displayed.' },
        'kb.nat.crash.b': { kybernos: 'La page native de Kybernos reste disponible.', en: 'Kybernos’s native Models page is still available.' },
        'kb.models.menu.sync': { kybernos: 'Synchroniser tous les modèles avec models.dev', en: 'Sync all models with models.dev' },
        'kb.models.mx.filter': { kybernos: 'cliquer pour filtrer', en: 'click to filter' },
        'kb.pv.title.add': { kybernos: 'Ajouter un fournisseur de modèles', en: 'Add model provider' },
        'kb.pv.diag': { kybernos: 'Config à réparer', en: 'Config error' },
        'kb.pv.custom': { kybernos: 'Perso', en: 'Custom' },
        'kb.pv.builtin': { kybernos: 'Intégré à Kybernos', en: 'Built into Kybernos' },
        'kb.pv.edit': { kybernos: 'Modifier {slug}', en: 'Edit {slug}' },
        'kb.pv.more': { kybernos: 'Plus d’actions pour {slug}', en: 'More for {slug}' },
        'kb.pv.more.page': { kybernos: 'Plus d’actions', en: 'More actions' },
        'kb.pv.close': { kybernos: 'Fermer', en: 'Close' },
        'kb.pv.menu.add': { kybernos: 'Ajouter un modèle…', en: 'Add model…' },
        'kb.pv.menu.delete': { kybernos: 'Supprimer…', en: 'Delete…' },
        'kb.pv.key.ok': { kybernos: 'Clé API configurée', en: 'API key configured' },
        'kb.pv.key.missing': { kybernos: 'Clé API absente', en: 'API key missing' },
        'kb.pv.key.unknown': { kybernos: 'État de la clé inconnu', en: 'Key state unknown' },
        'kb.pv.ico.key1': { kybernos: '{n} clé API', en: '{n} API key' },
        'kb.pv.ico.keyN': { kybernos: '{n} clés API', en: '{n} API keys' },
        // The provider sheet: key check, models, custom models.
        'kb.sh.ck.checking': { kybernos: 'Vérification de la clé…', en: 'Checking the key…' },
        'kb.sh.ck.ok': { kybernos: 'Connecté, la clé fonctionne. {n} modèles trouvés.', en: 'Connected, the key works. {n} models found.' },
        'kb.sh.ck.ok1': { kybernos: 'Connecté, la clé fonctionne. 1 modèle trouvé.', en: 'Connected, the key works. 1 model found.' },
        'kb.sh.ck.listed': { kybernos: 'Ce fournisseur liste ses modèles sans clé : la tienne sera vérifiée à la première requête. {n} modèles trouvés.', en: 'This provider lists its models without a key, so yours is checked on the first request. {n} models found.' },
        'kb.sh.ck.keyless': { kybernos: '{n} modèles trouvés.', en: '{n} models found.' },
        'kb.sh.ck.refused': { kybernos: 'Le fournisseur refuse cette clé (HTTP {status}). Tu peux l’enregistrer quand même.', en: 'The provider refused this key (HTTP {status}). You can still save it.' },
        'kb.sh.ck.unreachable': { kybernos: 'Le fournisseur est injoignable. Tu peux enregistrer : la clé sera vérifiée plus tard.', en: 'The provider cannot be reached. You can save now; the key is checked later.' },
        'kb.sh.ck.unknown': { kybernos: 'La clé n’a pas pu être vérifiée. Tu peux l’enregistrer quand même.', en: 'The key could not be verified. You can still save it.' },
        'kb.sh.ck.again': { kybernos: 'Vérifier à nouveau', en: 'Check again' },
        'kb.chat.open': { kybernos: 'Continuer sur OpenAI ↗', en: 'Continue on OpenAI ↗' },
        'kb.chat.error': { kybernos: 'Connexion indisponible ou interrompue.', en: 'Sign-in unavailable or interrupted.' },
        'kb.chat.statusFailed': { kybernos: 'Impossible de vérifier la connexion à ChatGPT.', en: 'Could not check the ChatGPT connection.' },
        'kb.chat.oauthUnavailable': { kybernos: 'La connexion OAuth est indisponible pour le moment.', en: 'OAuth sign-in is currently unavailable.' },
        'kb.chat.incomplete': { kybernos: 'La connexion à ChatGPT n’a pas abouti.', en: 'ChatGPT sign-in did not finish.' },
        'kb.chat.busy': { kybernos: 'Une connexion à ChatGPT est déjà en cours.', en: 'A ChatGPT sign-in is already in progress.' },
        'kb.chat.disconnectFailed': { kybernos: 'Impossible de confirmer la déconnexion de ChatGPT.', en: 'Could not confirm sign-out from ChatGPT.' },
        'kb.chat.saved': { kybernos: 'Autorisation enregistrée', en: 'Authorization saved' },
        'kb.chat.reconnect': { kybernos: 'Reconnecter', en: 'Reconnect' },
        'kb.chat.disconnect': { kybernos: 'Déconnecter', en: 'Disconnect' },
        'kb.chat.confirm': { kybernos: 'Déconnecter ChatGPT sur cet appareil maintenant ? Les sessions Codex qui utilisent ce compte perdront leur accès.', en: 'Disconnect ChatGPT on this device now? Codex sessions using this account will lose access.' },
        'kb.chat.login': { kybernos: 'Se connecter avec ChatGPT', en: 'Sign in with ChatGPT' },
        'kb.chat.help': { kybernos: 'Comment ça marche ?', en: 'How does it work?' },
        'kb.sub.connected': { kybernos: 'Connecté via {app}', en: 'Connected via {app}' },
        'kb.sub.missing': { kybernos: 'Installe {app} sur l’ordinateur qui exécute DSH.', en: 'Install {app} on the computer running DSH.' },
        'kb.sub.login': { kybernos: 'Dans le terminal de cet ordinateur, lance la commande suivante, puis clique sur « Vérifier à nouveau ».', en: 'Run this command in the terminal on that computer, then select “Check again”.' },
        'kb.sub.signin': { kybernos: 'Se connecter via {app}', en: 'Sign in via {app}' },
        'kb.sub.scope': { kybernos: 'Anthropic reçoit des extraits de l’historique texte de tous les modèles, jusqu’à 4 pièces jointes du message (dont 2 images) et les résultats des outils autorisés, y compris les recherches en mémoire. Demande une maquette ou nomme le fichier à modifier. [write chemin] remplace un fichier. [worker deepseek] et [team review] transmettent la mission à OpenCode Go ; [cloud-team id] utilise le budget cloud.', en: 'Anthropic receives text history excerpts across models, up to 4 current attachments (including 2 images) and authorized tool results, including memory searches. Ask for a mockup or name the file to edit. [write path] replaces a file. [worker deepseek] and [team review] send the task to OpenCode Go; [cloud-team id] uses cloud budget.' },
        'kb.sub.off': { kybernos: 'Désactiver ici masque les modèles et bloque les appels dans DSH. Ta session {app} reste ouverte.', en: 'Turning this off hides the models and blocks calls in DSH. You stay signed in to {app}.' },
        'kb.sub.remove': { kybernos: 'Retire tes réglages de DSH sans déconnecter {app}.', en: 'Removes your settings from DSH without signing you out of {app}.' },
        'kb.sub.confirm': { kybernos: 'Supprimer les réglages de {name} dans DSH ? Ta session reste ouverte.', en: 'Remove the settings for {name} from DSH? You will stay signed in.' },
        'kb.sub.removed': { kybernos: 'Réglages supprimés dans DSH. Ta session reste ouverte.', en: 'Settings removed from DSH. You are still signed in.' },
        'kb.sub.unsupported': { kybernos: 'DSH ne peut pas exécuter ces modèles sur cet ordinateur.', en: 'DSH cannot run these models on this computer.' },
        'kb.sub.agy': { kybernos: 'Google reçoit jusqu’à 8 messages précédents (texte, tous modèles confondus) et les pièces jointes du message actuel : 4 fichiers maximum, dont 2 images. Texte UTF-8 et images uniquement. Antigravity peut conserver la conversation.', en: 'Google receives up to 8 previous messages (text across models) and current attachments: up to 4 files, including 2 images. UTF-8 text and images only. Antigravity may retain the conversation.' },
        'kb.sub.fail': { kybernos: 'Impossible d’enregistrer ces réglages. Vérifie la connexion et réessaie.', en: 'Could not save these settings. Check the connection and try again.' },
        'kb.sub.quota': { kybernos: '{n} % restants', en: '{n}% left' },
        'kb.sub.week': { kybernos: 'Semaine', en: 'Weekly' },
        'kb.sub.hours': { kybernos: '5 heures', en: '5-hour' },
        'kb.sub.reset': { kybernos: 'Renouvellement : {date}', en: 'Resets {date}' },
        'kb.sub.empty': { kybernos: 'Aucun modèle disponible.', en: 'No models available.' },
        'kb.sub.pick': { kybernos: 'Sélectionne au moins un modèle pour activer ce fournisseur.', en: 'Select at least one model to enable this provider.' },
        'kb.way.title': { kybernos: 'Passe par', en: 'Runs through' },
        'kb.way.cli': { kybernos: '{app} transmet la conversation depuis cet ordinateur. Dans le chat, ses propres outils sont coupés ; il les garde pour les tâches.', en: '{app} carries the conversation from this computer. Its own tools are off in chat; it keeps them for tasks.' },
        'kb.way.api': { kybernos: 'Kaby répond directement par {api}, avec tous ses outils.', en: 'Kaby answers directly through {api}, with all its tools.' },
        'kb.way.noapi': { kybernos: '{app} choisit lui-même son fournisseur : il n’a pas de chemin API.', en: '{app} picks its own provider, so it has no API way.' },
        'kb.way.tasks': { kybernos: '{app} travaille seulement sur des tâches : il n’a pas de modèle à choisir dans le chat.', en: '{app} only works on tasks: it has no model to pick in the chat.' },
        'kb.way.on': { kybernos: 'actif', en: 'on' },
        'kb.way.off': { kybernos: 'inactif', en: 'off' },
        'kb.way.parked': { kybernos: '{api} est désactivé dans Kybernos. Sa clé et ses modèles sont gardés.', en: '{api} is turned off in Kybernos. Its key and models are kept.' },
        'kb.way.enable': { kybernos: 'Réactiver {api}', en: 'Turn {api} back on' },
        'kb.cli.scope': { kybernos: '{app} reçoit jusqu’à 8 messages précédents (texte, tous modèles confondus) et les pièces jointes du message actuel : 4 fichiers maximum, dont 2 images. Texte UTF-8 et images uniquement.', en: '{app} receives up to 8 previous messages (text across models) and current attachments: up to 4 files, including 2 images. UTF-8 text and images only.' },
        'kb.cli.scope.text': { kybernos: '{app} reçoit jusqu’à 8 messages précédents (texte, tous modèles confondus) et les fichiers texte du message actuel, sans image. Il utilise le modèle choisi avec « hermes model » et garde la conversation dans son historique.', en: '{app} receives up to 8 previous messages (text across models) and the text files of the current message, no images. It uses the model chosen with “hermes model” and keeps the conversation in its history.' },
        'kb.cli.key': { kybernos: 'Clé API pour {app}', en: 'API key for {app}' },
        'kb.cli.key.qwen': { kybernos: 'Une clé Token Plan (sk-sp-…) ou une clé à l’usage. La clé Token Plan est réservée à Qwen Code.', en: 'A Token Plan key (sk-sp-…) or a pay-as-you-go key. The Token Plan key only works with Qwen Code.' },
        'kb.cli.key.gemini': { kybernos: 'Une clé de Google AI Studio. Celle de Google API sert aussi ici.', en: 'A Google AI Studio key. The Google API key also works here.' },
        'kb.cli.key.save': { kybernos: 'Enregistrer la clé', en: 'Save key' },
        'kb.cli.key.replace': { kybernos: 'Remplacer la clé', en: 'Replace key' },
        'kb.cli.key.needed': { kybernos: '{app} est installé. Il lui faut une clé API.', en: '{app} is installed. It needs an API key.' },
        'kb.cli.key.refused': { kybernos: 'Clé refusée. Vérifie-la et enregistre-la à nouveau.', en: 'Key refused. Check it and save it again.' },
        'kb.cli.key.fail': { kybernos: 'La clé n’a pas pu être enregistrée.', en: 'The key could not be saved.' },
        'kb.cli.old': { kybernos: 'Mets {app} à jour vers la version 2 pour l’utiliser dans le chat.', en: 'Update {app} to version 2 to use it in chat.' },
        'kb.cli.install': { kybernos: 'Installer {app}', en: 'Install {app}' },
        'kb.cli.install.ask': { kybernos: 'Kybernos va lancer cette commande sur ton ordinateur :', en: 'Kybernos will run this command on your computer:' },
        'kb.cli.install.go': { kybernos: 'Lancer l’installation', en: 'Run the install' },
        'kb.cli.install.run': { kybernos: 'Installation de {app} en cours. Tu peux fermer ce panneau.', en: 'Installing {app}. You can close this panel.' },
        'kb.cli.install.ko': { kybernos: 'L’installation a échoué. Le détail est dans Workers.', en: 'The install failed. Workers has the details.' },
        'kb.cli.install.path': { kybernos: '{app} est installé, mais Kybernos ne le voit pas encore : redémarre Kybernos.', en: '{app} is installed, but Kybernos does not see it yet: restart Kybernos.' },
        'kb.cli.tasks': { kybernos: 'Tâches', en: 'Tasks' },
        'kb.cli.task': { kybernos: 'Kaby peut lui confier des tâches', en: 'Kaby can hand it tasks' },
        'kb.cli.task.d': { kybernos: 'Kaby demande à {app} de faire une partie du travail, avec les outils de {app} et sans demander d’accord.', en: 'Kaby asks {app} to do part of the work, with {app}’s own tools and without asking for approval.' },
        'kb.cli.bg': { kybernos: 'Travaille en arrière-plan', en: 'Works in the background' },
        'kb.cli.bg.d': { kybernos: 'Tu continues à discuter pendant qu’il travaille.', en: 'You keep chatting while it works.' },
        'kb.cli.tasks.now': { kybernos: 'S’applique tout de suite. Nom, couleur et limites restent dans Workers.', en: 'Applies right away. Name, color and limits stay in Workers.' },
        'kb.cli.tasks.ko': { kybernos: 'Changement impossible. Ouvre Workers pour voir pourquoi.', en: 'Could not change it. Open Workers to see why.' },
        'kb.chat.note': { kybernos: 'Ouvre le lien OpenAI sur cet ordinateur et autorise Codex. Aucune clé API requise. La connexion est immédiate, même sans appliquer. La vérification contrôle l’autorisation locale, pas les quotas ni l’accès à chaque modèle du catalogue.', en: 'Open the OpenAI link on this computer and authorize Codex. No API key needed. Account changes take effect immediately, even without Apply. The check verifies local authorization, not quota or access to each catalog model.' },
        'kb.sh.m.sel': { kybernos: '{a} sur {b} sélectionnés', en: '{a} of {b} selected' },
        'kb.sh.m.all': { kybernos: 'Tous', en: 'All' },
        'kb.sh.m.none': { kybernos: 'Aucun', en: 'None' },
        'kb.sh.m.load': { kybernos: 'Chargement des modèles…', en: 'Loading the models…' },
        'kb.sh.m.nokey': { kybernos: 'Colle la clé ci-dessus : les modèles sont listés dès qu’elle fonctionne.', en: 'Paste the key above: the models are listed as soon as it works.' },
        'kb.sh.m.own': { kybernos: 'Tes modèles', en: 'Your models' },
        'kb.sh.m.own.del': { kybernos: 'Retirer {id}', en: 'Remove {id}' },
        'kb.sh.c.title': { kybernos: 'Ajouter un modèle personnalisé', en: 'Add a custom model' },
        'kb.sh.c.add': { kybernos: 'Ajouter', en: 'Add' },
        'kb.sh.c.dup': { kybernos: 'Ce modèle est déjà dans la liste.', en: 'This model is already in the list.' },
        'kb.sh.c.hint': { kybernos: 'Il est vérifié en arrière-plan. Tu peux enregistrer sans attendre.', en: 'It is checked in the background. You can save without waiting.' },
        'kb.sh.st.checking': { kybernos: 'Vérification…', en: 'Checking…' },
        'kb.sh.st.ok': { kybernos: 'Le modèle répond.', en: 'The model answers.' },
        'kb.sh.st.busy': { kybernos: 'Le modèle existe mais le fournisseur limite les appels pour l’instant.', en: 'The model exists, but the provider is rate-limiting calls right now.' },
        'kb.sh.st.fail': { kybernos: 'Le fournisseur ne connaît pas ce modèle, ou il ne répond pas.', en: 'The provider does not know this model, or it does not answer.' },
        'kb.sh.st.unknown': { kybernos: 'Impossible de vérifier ce modèle pour l’instant.', en: 'This model could not be checked right now.' },
        'kb.sh.st.later': { kybernos: 'Sera vérifié une fois la clé enregistrée.', en: 'Will be checked once the key is saved.' },
        'kb.sh.apply.anyway': { kybernos: 'Appliquer quand même', en: 'Apply anyway' },
        'kb.pv.wait.n': { kybernos: 'Fournisseurs sans clé ou désactivés ({n})', en: 'Providers with no key or switched off ({n})' },
        'kb.pv.wait.hint': { kybernos: 'Ils ne répondent à rien tant que leur clé n’est pas posée : ajoute-la, ou active-les.', en: 'They answer nothing until their key is set: add it, or switch them on.' },
        'kb.pv.empty.nokey.short': { kybernos: 'Ajouter la clé', en: 'Add the key' },
        'kb.pv.empty.fetch.short': { kybernos: 'Récupérer les modèles', en: 'Fetch models' },
        'kb.pv.empty.nokey': { kybernos: 'Pas encore de clé : ajoute-la, puis récupère les modèles.', en: 'No key yet: add it, then fetch the models.' },
        'kb.pv.empty.fetch': { kybernos: 'Aucun modèle pour l’instant : récupère-les chez le fournisseur.', en: 'No model yet: fetch them from the provider.' },
        'kb.pv.key.ph.set': { kybernos: 'Enregistrée · colle une clé pour la remplacer', en: 'Stored · paste a key to replace it' },
        'kb.pv.key.ph.blank': { kybernos: 'Saisis une clé, ou laisse vide pour l’authentification par environnement', en: 'Enter an API key, or leave blank to use environment authentication' },
        'kb.pv.customized': { kybernos: 'Réglages personnalisés', en: 'Customized settings' },
        'kb.pv.name': { kybernos: 'Nom affiché', en: 'Display name' },
        'kb.pv.url': { kybernos: 'URL de base', en: 'Base URL' },
        'kb.pv.url.default': { kybernos: 'Défaut du fournisseur', en: 'Provider default' },
        'kb.pv.proto': { kybernos: 'Protocole API', en: 'API protocol' },
        'kb.pv.proto.chat': { kybernos: 'OpenAI Chat Completions', en: 'OpenAI Chat Completions' },
        'kb.pv.proto.resp': { kybernos: 'OpenAI Responses', en: 'OpenAI Responses' },
        'kb.pv.proto.msgs': { kybernos: 'Anthropic Messages', en: 'Anthropic Messages' },
        'kb.pv.provider.id': { kybernos: 'Identifiant du fournisseur', en: 'Provider ID' },
        'kb.pv.provider.id.hint': { kybernos: 'Identifiant en minuscules, commençant par une lettre, qui nomme ce fournisseur dans les requêtes et comme nom de son identifiant de clé.', en: 'Lowercase identifier, starting with a letter, that uniquely names this provider in requests and as its credential name.' },
        'kb.pv.models': { kybernos: 'Modèles', en: 'Models' },
        'kb.pv.model.id': { kybernos: 'Identifiant du modèle', en: 'Model ID' },
        'kb.pv.model.name': { kybernos: 'Nom affiché', en: 'Display name' },
        'kb.pv.model.del': { kybernos: 'Supprimer le modèle {n}', en: 'Delete model {n}' },
        'kb.pv.model.add': { kybernos: 'Ajouter un modèle', en: 'Add model' },
        'kb.pv.models.none': { kybernos: 'Aucun modèle ne sera proposé dans le sélecteur. Les identifiants non listés peuvent toujours être envoyés directement.', en: 'No models will be shown in the selector. Unlisted IDs can still be sent directly.' },
        'kb.pv.models.catalog': { kybernos: 'Ce fournisseur utilise son catalogue. Ajoute un modèle seulement pour en déclarer un de plus.', en: 'This provider uses its catalog. Add a model only to declare an extra one.' },
        'kb.pv.apply': { kybernos: 'Appliquer', en: 'Apply' },
        'kb.pv.cancel': { kybernos: 'Annuler', en: 'Cancel' },
        'kb.pv.create': { kybernos: 'Créer le fournisseur', en: 'Create provider' },
        'kb.pv.saved': { kybernos: 'Appliqué. Pris en compte à la prochaine requête, sans redémarrage.', en: 'Applied. It takes effect on the next request, no restart.' },
        'kb.pv.saved.key.ko': { kybernos: 'Appliqué, mais la clé n’a pas pu être enregistrée.', en: 'Applied, but the key could not be saved.' },
        'kb.pv.save.err': { kybernos: 'Impossible d’appliquer : {raison}', en: 'Could not apply: {raison}' },
        'kb.pv.add.err': { kybernos: 'Impossible d’ajouter : {raison}', en: 'Could not add: {raison}' },
        'kb.pv.del.title': { kybernos: 'Supprimer {slug} ?', en: 'Delete {slug}?' },
        'kb.pv.del.body1': { kybernos: 'Cela retire le fournisseur, son modèle, ses surcharges et sa clé. Pour tout garder, désactive-le plutôt.', en: 'This removes the provider, its model, its overrides and its key. To keep it, disable it instead.' },
        'kb.pv.del.body': { kybernos: 'Cela retire le fournisseur, ses {n} modèles, leurs surcharges et sa clé. Pour tout garder, désactive-le plutôt.', en: 'This removes the provider, its {n} models, their overrides and its key. To keep them, disable it instead.' },
        'kb.pv.del.type': { kybernos: 'Saisis {slug} pour confirmer', en: 'Type {slug} to confirm' },
        'kb.pv.del.ok': { kybernos: 'Supprimer le fournisseur', en: 'Delete provider' },
        'kb.pv.del.instead': { kybernos: 'Désactiver plutôt', en: 'Disable instead' },
        'kb.pv.del.err': { kybernos: 'Impossible de supprimer {slug} : {raison}', en: 'Could not delete {slug}: {raison}' },
        'kb.pv.zone.off': { kybernos: 'Activé', en: 'Enabled' },
        'kb.pv.zone.off.d': { kybernos: 'Désactive-le pour masquer ses modèles et bloquer les appels. Rien n’est supprimé.', en: 'Turn it off to hide its models and block calls. Nothing is deleted.' },
        'kb.pv.sw.aria': { kybernos: '{slug} activé', en: '{slug} enabled' },
        'kb.pv.zone.del': { kybernos: 'Supprimer le fournisseur', en: 'Delete provider' },
        'kb.pv.zone.del.d': { kybernos: 'Le retire avec ses modèles, ses surcharges et sa clé.', en: 'Removes it with its models, overrides and key.' },
        'kb.pv.hostnote': { kybernos: 'Désactiver demande un redémarrage de Kybernos : la nouvelle version n’est pas encore chargée.', en: 'Disabling needs a Kybernos restart: the new version is not loaded yet.' },
        'kb.pv.err.pick': { kybernos: 'Choisis un fournisseur.', en: 'Choose a provider.' },
        'kb.pv.err.slug': { kybernos: 'Identifiant invalide : minuscules, chiffres et tirets.', en: 'Invalid identifier: lowercase letters, digits and dashes.' },
        'kb.pv.err.taken': { kybernos: 'Ce fournisseur existe déjà.', en: 'This provider already exists.' },
        'kb.pv.err.url': { kybernos: 'URL de base invalide : http(s) requis.', en: 'Invalid base URL: http(s) required.' },
        'kb.pv.err.models': { kybernos: 'Ajoute au moins un modèle : rien ne peut le deviner.', en: 'Add at least one model: nothing can default it.' },
        'kb.pv.err.template': { kybernos: 'Remplace ${…} par les valeurs de ton compte.', en: 'Replace the ${…} with your account’s values.' },
        'kb.pv.search': { kybernos: 'Rechercher un fournisseur ou un modèle', en: 'Search providers or models' },
        'kb.pv.search.none': { kybernos: 'Aucun fournisseur ne correspond.', en: 'No matching providers.' },
        'kb.models.search': { kybernos: 'Rechercher par nom, id, fournisseur ou type', en: 'Search by name, id, provider or type' },
        'kb.models.allprov': { kybernos: 'Tous les fournisseurs', en: 'All providers' },
        'kb.models.alltypes': { kybernos: 'Tous les types', en: 'All types' },
        'kb.models.anystatus': { kybernos: 'Tous les états', en: 'Any status' },
        'kb.models.statut.ov': { kybernos: 'Avec surcharges', en: 'Has overrides' },
        'kb.models.statut.sync': { kybernos: 'Synchronisés', en: 'Synced' },
        'kb.models.statut.pending': { kybernos: 'Pas encore synchronisés', en: 'Not synced yet' },
        'kb.models.sort': { kybernos: 'Trier', en: 'Sort' },
        'kb.models.filter.prov': { kybernos: 'Fournisseur', en: 'Provider' },
        'kb.models.filter.type': { kybernos: 'Type', en: 'Type' },
        'kb.models.filter.statut': { kybernos: 'État', en: 'Status' },
        'kb.models.tri.score': { kybernos: 'Score (le plus haut d’abord)', en: 'Score (highest first)' },
        'kb.models.filter.score': { kybernos: 'Score', en: 'Score' },
        'kb.models.score.any': { kybernos: 'Tous', en: 'Any' },
        'kb.models.score.min': { kybernos: '{n} et plus', en: '{n}+' },
        'kb.models.score.badge': { kybernos: 'Indice d’intelligence {n} — Artificial Analysis (plus haut = mieux)', en: 'Intelligence index {n} — Artificial Analysis (higher is better)' },
        'kb.models.tri.name': { kybernos: 'Nom', en: 'Name' },
        'kb.models.tri.context': { kybernos: 'Contexte', en: 'Context' },
        'kb.models.tri.provider': { kybernos: 'Fournisseur', en: 'Provider' },
        // SHORT values for the filter trigger: the Settings box is only
        // 556 or 720 px wide, « Provider · All providers » on four filters wrapped
        // there. The drop-down menu keeps the long labels.
        'kb.models.opt.allprov': { kybernos: 'Tous', en: 'All' },
        'kb.models.opt.alltypes': { kybernos: 'Tous', en: 'All' },
        'kb.models.opt.anystatus': { kybernos: 'Indifférent', en: 'Any' },
        'kb.models.reset': { kybernos: 'Réinitialiser les filtres', en: 'Reset filters' },
        'kb.models.count': { kybernos: '{a} sur {b} modèles', en: '{a} of {b} models' },
        'kb.models.filter.cap': { kybernos: 'Capacité', en: 'Capability' },
        'kb.models.opt.allcaps': { kybernos: 'Toutes', en: 'All' },
        'kb.models.cap.n': { kybernos: '{n} choisies', en: '{n} selected' },
        // models.dev is read in the background: the results bar says where that stands instead of offering a button.
        'kb.models.syncbg.running': { kybernos: 'models.dev · lecture en arrière-plan…', en: 'models.dev · syncing in the background…' },
        'kb.models.syncbg.count': { kybernos: 'models.dev · lecture en arrière-plan… {a}/{b}', en: 'models.dev · syncing in the background… {a}/{b}' },
        'kb.models.syncbg.done': { kybernos: 'models.dev · synchronisé {when}', en: 'models.dev · synced {when}' },
        'kb.models.syncbg.now': { kybernos: 'à l’instant', en: 'just now' },
        'kb.models.syncbg.min': { kybernos: 'il y a {n} min', en: '{n} min ago' },
        'kb.models.syncbg.h': { kybernos: 'il y a {n} h', en: '{n} h ago' },
        'kb.models.syncbg.fail': { kybernos: 'models.dev · injoignable, nouvel essai plus tard', en: 'models.dev · unreachable, will try again later' },
        'kb.models.syncbg.idle': { kybernos: 'models.dev · pas encore lu', en: 'models.dev · not read yet' },
        'kb.models.syncbg.tip': { kybernos: 'models.dev se lit tout seul, en arrière-plan. « Tout synchroniser » est dans le menu ⋯.', en: 'models.dev is read by itself, in the background. “Sync all” is in the ⋯ menu.' },
        'kb.models.col.model': { kybernos: 'Modèle', en: 'Model' },
        'kb.models.col.prov': { kybernos: 'Fournisseur', en: 'Provider' },
        'kb.models.col.caps': { kybernos: 'Capacités', en: 'Capabilities' },
        'kb.models.col.context': { kybernos: 'Contexte', en: 'Context' },
        'kb.models.col.price': { kybernos: 'Prix entrée / sortie', en: 'Price in / out' },
        'kb.models.col.source': { kybernos: 'Source', en: 'Source' },
        'kb.models.col.synced': { kybernos: 'Synchronisé', en: 'Synced' },
        'kb.models.col.pending': { kybernos: 'Pas encore synchronisé', en: 'Not synced' },
        'kb.models.col.nosync': { kybernos: 'Sans fiche', en: 'No match' },
        'kb.models.col.fetching': { kybernos: 'Synchronisation…', en: 'Fetching…' },
        'kb.models.col.previewed': { kybernos: '{n} prévisualisées', en: '{n} previewed' },
        'kb.models.ovline': { kybernos: '{n} surcharges · {m} appliquées', en: '{n} overrides · {m} applied' },
        'kb.models.ovline1': { kybernos: '1 surcharge · {m} appliquée', en: '1 override · {m} applied' },
        // The row's amber pill: short on screen, complete in the tooltip.
        'kb.models.ovpill': { kybernos: '{n} surcharges', en: '{n} overrides' },
        'kb.models.ovpill1': { kybernos: '1 surcharge', en: '1 override' },
        'kb.models.ovtip': { kybernos: '{n} surcharges déclarées · {m} changent réellement le comportement du modèle', en: '{n} overrides declared · {m} actually change how the model behaves' },
        'kb.models.textonly': { kybernos: 'Texte seul', en: 'Text only' },
        'kb.models.more': { kybernos: '+{n}', en: '+{n}' },
        'kb.models.prov.local': { kybernos: 'Ajouté ici', en: 'Added here' },
        'kb.models.w.unknown': { kybernos: 'Inconnu', en: 'Unknown' },
        'kb.models.w.open': { kybernos: 'Poids ouverts', en: 'Open weights' },
        'kb.models.w.closed': { kybernos: 'Poids fermés', en: 'Closed weights' },
        // model types
        'kb.models.t.chat': { kybernos: 'Chat', en: 'Chat' },
        'kb.models.t.embedding': { kybernos: 'Embedding', en: 'Embedding' },
        'kb.models.t.image': { kybernos: 'Image', en: 'Image' },
        'kb.models.t.video': { kybernos: 'Vidéo', en: 'Video' },
        'kb.models.t.audio': { kybernos: 'Audio', en: 'Audio' },
        'kb.models.t.realtime': { kybernos: 'Temps réel', en: 'Realtime' },
        'kb.models.t.rerank': { kybernos: 'Rerank', en: 'Rerank' },
        'kb.models.t.moderation': { kybernos: 'Modération', en: 'Moderation' },
        'kb.models.phase.sample': { kybernos: 'Jeu de données figé — aucune écriture (phase sans câblage)', en: 'Fixed sample data — nothing is written (pre-wiring phase)' },
        'kb.models.phase.live': { kybernos: 'Catalogue vivant — les réglages marqués d\u2019un maillon s\u2019appliquent déjà à Kybernos', en: 'Live data — the settings marked with a link already apply to Kybernos' },
        'kb.models.loading': { kybernos: 'Lecture de tes réglages…', en: 'Reading your settings…' },
        'kb.models.reload': { kybernos: 'Réessayer', en: 'Retry' },
        'kb.models.loaderror': { kybernos: 'Lecture impossible', en: 'Load failed' },
        // A route of this plugin's host half that does not answer (DSH not restarted after an update): the same sentence as the other settings pages.
        'kb.models.hostdown': { kybernos: 'L’assistant de cette page ne répond pas. Si l’appli vient d’être mise à jour, redémarre-la, puis appuie sur Réessayer.', en: 'This page’s helper is not answering. If the app was just updated, restart it, then press Retry.' },
        'kb.models.empty.live': { kybernos: 'aucun modèle configuré dans llm-pi-ai', en: 'no model configured in llm-pi-ai' },
        'kb.models.route': { kybernos: 'route', en: 'route' },
        // ── « AI Providers and Models » header block (settings.models.header) ──
        // ── Kybernos Cloud card (redesign of 2026-09-21, from the mock-up) ─
        // The English follows the mock-up word for word; the French translates it.
        'kb.hero.badge': { kybernos: 'Recommandé', en: 'Recommended' },
        'kb.hero.connected': { kybernos: 'Connecté', en: 'Connected' },
        'kb.gpu.subtitle': { kybernos: 'Calcul à la demande', en: 'On-demand compute' },
        'kb.gpu.discover': { kybernos: 'Découvrir', en: 'Discover' },
        'kb.gpu.title': { kybernos: 'Ton IA privée.', en: 'Your private AI.' },
        'kb.gpu.control': { kybernos: 'Tu gardes la main.', en: 'You stay in control.' },
        'kb.gpu.lead': { kybernos: 'Crée des images, des vidéos, du texte et du son sur les GPU de Kybernos, sans serveur à installer.', en: 'Create images, video, text and audio on Kybernos GPUs without setting up a server.' },
        'kb.gpu.private': { kybernos: 'Un espace privé, même en équipe', en: 'A private space, even on a team' },
        'kb.gpu.private.desc': { kybernos: 'Tu partages la puissance du GPU avec ton équipe, pas tes fichiers ni tes conversations.', en: 'Share GPU power with your team, not your files or conversations.' },
        'kb.gpu.open': { kybernos: 'Le libre choix de tes modèles', en: 'Choose your models' },
        'kb.gpu.open.desc': { kybernos: 'Choisis tes modèles ouverts sans dépendre d’un seul fournisseur.', en: 'Choose open models without depending on a single provider.' },
        'kb.gpu.access': { kybernos: 'Dans Kaby, avec ton compte', en: 'In Kaby, with your account' },
        'kb.gpu.access.desc': { kybernos: 'Retrouve les modèles de ton espace personnel ou de ton équipe, sans clé à saisir.', en: 'Use models from your personal or team workspace without entering a key.' },
        'kb.gpu.manage': { kybernos: 'Gérer mes GPU', en: 'Manage my GPUs' },
        'kb.gpu.connect': { kybernos: 'Connecter', en: 'Connect' },
        'kb.gpu.account': { kybernos: 'Compte Kybernos', en: 'Kybernos account' },
        'kb.gpu.login': { kybernos: 'Se connecter avec Kybernos', en: 'Sign in with Kybernos' },
        'kb.gpu.noKey': { kybernos: 'Les clés API personnelles ne donnent pas accès aux GPU. Le partage par clé GPU n’est pas encore disponible. Utilise ton compte Kybernos.', en: 'Personal API keys do not grant GPU access. Shared GPU keys are not available yet. Use your Kybernos account.' },
        'kb.gpu.failed': { kybernos: 'Impossible de charger le catalogue GPU. Vérifie ta connexion à Kybernos et réessaie.', en: 'Could not load the GPU catalog. Check your Kybernos connection and try again.' },
        'kb.gpu.saveError': { kybernos: 'Modification non confirmée. Actualise les modèles de l’espace actif et réessaie.', en: 'Change not confirmed. Refresh the active workspace’s models and try again.' },
        'kb.gpu.empty': { kybernos: 'Aucun modèle de texte disponible dans cet espace. Vérifie la configuration sur Kybernos Server.', en: 'No text models are available in this workspace. Check the configuration on Kybernos Server.' },
        'kb.gpu.text': { kybernos: 'Modèles de texte de l’espace actif', en: 'Text models in the active workspace' },
        'kb.gpu.enable': { kybernos: 'Activer Kybernos GPU', en: 'Enable Kybernos GPU' },
        'kb.gpu.enable.desc': { kybernos: 'Désactive pour bloquer les appels de ce fournisseur sans perdre ta sélection.', en: 'Turn off to block calls to this provider without losing your selection.' },
        'kb.gpu.pick': { kybernos: 'Sélectionne au moins un modèle.', en: 'Select at least one model.' },
        'kb.hero.title.free': { kybernos: 'Commence gratuitement', en: 'Start for free' },
        'kb.hero.title.in': { kybernos: '{n} modèles inclus', en: '{n} models included' },
        'kb.hero.title.in.one': { kybernos: '1 modèle inclus', en: '1 model included' },
        'kb.hero.connect': { kybernos: 'Connecter Kybernos Cloud', en: 'Connect to Kybernos Cloud' },
        'kb.hero.connect.short': { kybernos: 'Connecter', en: 'Connect' },
        'kb.hero.addkey.short': { kybernos: 'ou ajouter une clé', en: 'or add a key' },
        'kb.hero.models.tip': { kybernos: 'Voir les modèles de Kybernos Cloud', en: 'See the Kybernos Cloud models' },
        'kb.hero.connect.tip': { kybernos: 'Ouvre la carte Kybernos Cloud (appairage, profil, import des modèles).', en: 'Opens the Kybernos Cloud card (pairing, profile, model import).' },
        'kb.hero.addkey': { kybernos: 'Ajoute ta clé d\u2019API', en: 'Add your API key' },
        'kb.hero.addkey.tip': { kybernos: 'Ouvre l\u2019ajout de fournisseur natif — ta propre clé, ta propre route ; la carte n\u2019écrit rien.', en: 'Opens the native Add provider flow — your own key, your own route; the card writes nothing.' },
        'kb.models.local': { kybernos: 'ligne locale — non déclarée dans tes réglages', en: 'local row — not declared in your settings' },
        'kb.models.readonly': { kybernos: 'Les réglages sont en LECTURE SEULE : aucune écriture possible.', en: 'Your settings are READ-ONLY: no write is possible.' },
        'kb.models.error.remote': { kybernos: 'remotes indisponibles', en: 'remotes unavailable' },
        'kb.models.error.readonly': { kybernos: 'réglages en lecture seule', en: 'settings are read-only' },
        'kb.models.error.nokey': { kybernos: 'renseigne la route et l identifiant', en: 'set the route and the model id' },
        'kb.models.error.path': { kybernos: 'chemin d écriture inconnu', en: 'unknown write path' },
        'kb.models.error.local': { kybernos: 'ligne locale : les champs appliqués exigent un modèle déclaré', en: 'local row: applied fields need a declared model' },
        'kb.models.error.managed': { kybernos: 'géré par ton compte Kybernos : rien à modifier ici', en: 'managed by your Kybernos account: nothing to change here' },
        'kb.models.creation': { kybernos: 'Modèle de création, géré par ton compte Kybernos : rien à régler et aucune clé à saisir. Le prix est celui d\'une unité.', en: 'Creation model, managed by your Kybernos account: nothing to set up and no key to enter. The price is that of one unit.' },
        'kb.models.unit.image': { kybernos: 'image', en: 'image' },
        'kb.models.unit.second': { kybernos: 's', en: 's' },
        'kb.models.unit.thousand_characters': { kybernos: '1 000 car.', en: '1,000 chars' },
        'kb.models.error.number': { kybernos: 'entre un nombre positif (131072, 256K, 1M)', en: 'enter a positive count (131072, 256K, 1M)' },
        'kb.models.error.wire': { kybernos: 'valeur non traduisible (niveaux de raisonnement inconnus : synchronise d abord)', en: 'value cannot be translated (unknown reasoning levels: sync first)' },
        'kb.models.error.conflict': { kybernos: 'Tes réglages ont changé entre-temps — relus', en: 'Your settings changed meanwhile — reloaded' },
        'kb.models.error.refus': { kybernos: 'refusé par l’application', en: 'refused by the app' },
        'kb.models.error.reseau': { kybernos: 'erreur réseau', en: 'network error' },
        'kb.models.error.index': { kybernos: "l index models.dev n est pas disponible sur ce poste — les valeurs de tes réglages restent la seule source", en: 'the models.dev index is not available on this machine — the values in your settings remain the only source' },
        'kb.models.error.herite': { kybernos: 'les modèles de cette route viennent d une couche inférieure — ce panneau ne réécrit pas une liste héritée', en: 'this route\'s models come from a lower layer — this panel does not rewrite an inherited list' },
        'kb.models.input.implicite.route': { kybernos: 'input non déclaré : les pastilles montrent le défaut de la route', en: 'input not declared: the chips show the route default' },
        'kb.models.input.implicite.defaut': { kybernos: 'input non déclaré : les pastilles montrent le défaut (texte)', en: 'input not declared: the chips show the default (text)' },
        'kb.models.remove.annotations': { kybernos: 'Effacer les annotations de', en: 'Clear annotations of' },
        'kb.models.remove.note': { kybernos: 'annotations effacées — les surcharges de tes réglages restent (retire-les champ par champ)', en: 'annotations cleared — the overrides in your settings remain (remove them field by field)' },
        'kb.models.restore.arm': { kybernos: 'Confirmer : retirer TOUTES les surcharges ?', en: 'Confirm: remove ALL overrides?' },
        'kb.models.restore.note': { kybernos: 'surcharges retirées : ', en: 'overrides removed: ' },
        'kb.models.error.nomatch': { kybernos: 'models.dev ne connaît pas ce modèle — aucun préremplissage', en: 'models.dev does not know this model — no prefill' },
        'kb.models.error': { kybernos: 'Écriture refusée', en: 'Write refused' },
      }
      const m = (key, vars) => {
        const lang = kbIsFr() ? 'kybernos' : 'en'
        const entry = KB_M_T[key]
        let text = entry === null || entry === undefined ? key : (entry[lang] !== undefined ? entry[lang] : (entry.en !== undefined ? entry.en : key))
        if (vars !== null && vars !== undefined) {
          for (const k of Object.keys(vars)) text = text.split('{' + k + '}').join(String(vars[k]))
        }
        return text
      }

      // Paid Kybernos Cloud providers the workspace has not accepted yet (server ADR 0048, owner decision 2026-12-09: any provider is accepted from the app). Their models are listed but
      // every call is refused `provider_not_accepted`, the picture models of Vercel included: the banner says so, shows the server's statement and sends its digest back on « Accept ».
      // The free ones are left to the « Free models » tab, which asks the same agreement when a model is picked. Nothing is drawn when nothing waits or the list does not read.
      const kbmPendingOf = (body) => (body !== null && typeof body === 'object' && body.ok === true && Array.isArray(body.providers) ? body.providers : [])
        .filter((p) => p !== null && typeof p === 'object' && p.status !== 'accepted' && p.free_only !== true && typeof p.provider_id === 'string' && typeof p.digest === 'string' && /^[0-9a-f]{64}$/.test(p.digest))
      const KbmPendingProviders = () => {
        const listPair = React.useState([])
        const ackPair = React.useState(false)
        const phasePair = React.useState('idle')
        const errPair = React.useState('')
        React.useEffect(() => {
          let dead = false
          ;(async () => {
            let body = null
            try { body = await (await window.fetch('/kybernos-cloud/llm/acceptances', { cache: 'no-store', credentials: 'same-origin', headers: { accept: 'application/json' } })).json() } catch (e) { body = null }
            if (!dead) listPair[1](kbmPendingOf(body))
          })()
          return () => { dead = true }
        }, [])
        const list = listPair[0]
        if (phasePair[0] === 'done') return h('div', { className: 'kbm-note', 'data-kbm': 'acc-done', role: 'status' }, m('kb.acc.done'))
        if (list.length === 0) return null
        const count = list.reduce((n, p) => n + (Array.isArray(p.models) ? p.models.length : 0), 0)
        const who = list.map((p) => p.provider_id).join(', ')
        const statements = list.map((p) => (typeof p.statement === 'string' ? p.statement.trim() : '')).filter((t, i, all) => t !== '' && all.indexOf(t) === i)
        const accept = async () => {
          phasePair[1]('busy')
          errPair[1]('')
          for (const p of list) {
            let a = null
            try { a = await (await window.fetch('/kybernos-cloud/llm/accept', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ provider_id: p.provider_id, digest: p.digest }) })).json() } catch (e) { a = null }
            if (a === null || a.ok !== true) { phasePair[1]('idle'); errPair[1](m('kb.acc.fail') + ' (' + String((a && a.error) || 'error') + ')'); return }
          }
          phasePair[1]('done')
        }
        return h('div', { className: 'kbm-note', 'data-kbm': 'acc-pending', 'data-provider': who, role: 'group', 'aria-label': m('kb.acc.title', { n: String(count) }) },
          h('div', { style: { fontWeight: 600 } }, m('kb.acc.title', { n: String(count) })),
          h('div', null, m('kb.acc.s')),
          statements.length > 0 ? h('details', { 'data-kbm': 'acc-details' }, h('summary', null, m('kb.acc.details')), statements.map((t, i) => h('p', { key: 'st' + i, style: { whiteSpace: 'pre-wrap', fontSize: '12px' } }, t))) : null,
          h('label', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
            h('input', { type: 'checkbox', checked: ackPair[0], 'data-kbm': 'acc-ack', onChange: (ev) => ackPair[1](ev.target.checked) }),
            h('span', null, m('kb.acc.ack'))),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm', 'data-kbm': 'acc-go', disabled: ackPair[0] !== true || phasePair[0] === 'busy', onClick: accept }, m('kb.acc.go')),
          errPair[0] !== '' ? h('div', { role: 'alert', 'data-kbm': 'acc-err' }, errPair[0]) : null)
      }

      // ── icons: exact paths of the mock-up (Lucide) ─────────────────────
      const ICONS = {
        type: ['M4 7V4h16v3', 'M9 20h6', 'M12 4v16'],
        eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
        video: ['M15 10l4.55-2.28A1 1 0 0 1 21 8.62v6.76a1 1 0 0 1-1.45.9L15 14', 'M4 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z'],
        mic: ['M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z', 'M19 11a7 7 0 0 1-14 0', 'M12 18v4'],
        volume: ['M11 5L6 9H2v6h4l5 4V5z', 'M15.5 8.5a5 5 0 0 1 0 7', 'M19 5a10 10 0 0 1 0 14'],
        image: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8.5 8a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z', 'M21 15l-5-5L5 21'],
        film: ['M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z', 'M7 3v18', 'M17 3v18', 'M3 12h18', 'M3 7.5h4', 'M3 16.5h4', 'M17 7.5h4', 'M17 16.5h4'],
        wrench: ['M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z'],
        globe: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M2 12h20', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'],
        headphones: ['M3 14v-2a9 9 0 0 1 18 0v2', 'M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z', 'M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z'],
        bulb: ['M9 18h6', 'M10 22h4', 'M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2z'],
        braces: ['M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1', 'M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1'],
        thermometer: ['M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z'],
        chat: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z'],
        layers: ['M12 2 2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
        bars: ['M2 10v3', 'M6 6v11', 'M10 3v18', 'M14 8v7', 'M18 5v13', 'M22 10v3'],
        rerank: ['M21 16l-4 4-4-4', 'M17 20V4', 'M3 8l4-4 4 4', 'M7 4v16'],
        shield: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z'],
        chevron: ['M9 6l6 6-6 6'],
        trash: ['M3 6h18', 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2', 'M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14', 'M10 11v6', 'M14 11v6'],
        revert: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11'],
        refresh: ['M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M8 16H3v5'],
        download: ['M12 3v12', 'M7 10l5 5 5-5', 'M4 21h16'],
        clock: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 7v5l3 2'],
        check: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M8 12l3 3 5-6'],
        info: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M12 8h.01', 'M11 12h1v4h1'],
        alert: ['M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', 'M12 9v4', 'M12 17h.01'],
        link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
        tag: ['M20.59 13.41 12 22l-9-9V4a1 1 0 0 1 1-1h9l8.59 8.59a2 2 0 0 1 0 2.82z', 'M7 7h.01'],
        external: ['M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6', 'M15 3h6v6', 'M10 14 21 3'],
        plus: ['M12 5v14', 'M5 12h14'],
        pencil: ['M12 20h9', 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z'],
        more: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
        x: ['M6 6l12 12', 'M18 6 6 18'],
        undo: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
        // the Kybernos Cloud card (mock-up 2026-09-21): CTA arrow,
        // personal API key, cloud (brand, path of the kybernos-cloud plugin)
        arrowright: ['M5 12h14', 'M12 5l7 7-7 7'],
        key: ['M15.5 7.5l3 3L22 7l-3-3-3.5 3.5z', 'M12 3a5 5 0 0 0-4.9 6L2.6 13.5a2 2 0 0 0-.6 1.4V19a2 2 0 0 0 2 2h3a1 1 0 0 0 1-1v-1h1a1 1 0 0 0 1-1v-1h1a2 2 0 0 0 1.4-.6l.5-.5A5 5 0 0 0 12 3z'],
        cloud: ['M7 18h10a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.1 9.2 3.9 3.9 0 0 0 7 18Z'],
        cube: ['M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z', 'M3.3 7 12 12l8.7-5', 'M12 22V12'],
        // the filter bar: a funnel, a sort, an A-to-Z
        filter: ['M4 5h16l-6 8v6l-4-2v-4L4 5z'],
        sort: ['M4 7h16', 'M7 12h10', 'M10 17h4'],
        az: ['M3 17l3-9 3 9', 'M4 14h4', 'M13 8h6l-6 8h6'],
        // All / Premium / Free / Local: layers for the filter, a chip for « on this computer »
        layers: ['M12 2 2 7l10 5 10-5-10-5z', 'M2 17l10 5 10-5', 'M2 12l10 5 10-5'],
        cpu: ['M6 6h12v12H6z', 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4'],
        // the use tabs of the Providers tab (mock-up v11): all, text and code, voice, face, phone line, image and video
        grid: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M3 14h7v7H3z', 'M14 14h7v7h-7z'],
        code: ['m16 18 6-6-6-6', 'm8 6-6 6 6 6'],
        mic: ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z', 'M19 10v2a7 7 0 0 1-14 0v-2', 'M12 19v3'],
        smile: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M8 14s1.5 2 4 2 4-2 4-2', 'M9 9h.01', 'M15 9h.01'],
        phone: ['M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z'],
        photo: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M9 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'm21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21'],
      }
      const Ic = (name, size) => {
        const d = ICONS[name]
        if (d === undefined) return null
        const w = size === undefined ? 16 : size
        return h('svg', { width: w, height: w, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false', style: { flex: 'none' } },
          d.map((p, i) => h('path', { d: p, key: i })))
      }

      // ── styles: the same contract as the repository's other plugins ───────────
      const styles = (() => {
        const tags = new Set()
        return {
          insert(css) {
            if (typeof css !== 'string') throw new Error('styles.insert(css) needs a CSS string')
            const tag = document.createElement('style')
            tag.dataset.plugin = '@local/kybernos-models'
            tag.textContent = css
            document.head.append(tag)
            tags.add(tag)
            return () => { tags.delete(tag); tag.remove() }
          },
          get count() { return tags.size },
        }
      })()

      // ── DSH-CONTROLS:BEGIN ── (generated by scripts/build-model-catalog-css.mjs) ──
      // @deepseek-ai/dsh-client-ui-primitives@0.1.6-alpha.2 — 21761 characters, 11 modules.
      const DSH_CONTROLS_CSS = "/* ── Button — the actions (h36 r18 capsule, primary/ghost/outline/toolbar variants) ─────────────────────────────── */\n/* Capsule geometry from the figma Button component (1:155 instances:\n * h36, pad 14/7, gap 4, r18; the wide New Session form is r24 at h38 —\n * owners with the wide form set their own radius/width). */\n.kbm-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 4px;\n  border: none;\n  border-radius: 18px;\n  cursor: pointer;\n  font-size: 14px;\n  line-height: 22px;\n  color: var(--dsw-alias-label-primary);\n  background: transparent;\n  padding: 0 14px;\n}\n\n.kbm-btn:disabled {\n  cursor: not-allowed;\n  opacity: 0.4;\n}\n\n.kbm-btn-md {\n  height: 36px;\n}\n\n/* Compact height for dense rows; no dedicated figma node (Icon_container\n * 28x28 is the icon-only form) — geometry is ours. */\n.kbm-btn-sm {\n  height: 28px;\n  font-size: 12px;\n  line-height: 18px;\n  padding: 0 10px;\n  border-radius: 14px;\n}\n\n.kbm-btn-primary {\n  background: var(--dsw-alias-button-primary-fill);\n  color: var(--dsw-alias-label-primary-foreground);\n}\n\n.kbm-btn-primary:hover:not(:disabled) {\n  background: var(--dsw-alias-button-primary-hover);\n}\n\n.kbm-btn-ghost:hover:not(:disabled) {\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n\n.kbm-btn-ghost:active:not(:disabled) {\n  background: var(--dsw-alias-interactive-bg-active);\n}\n\n/* Dialog Cancel (figma 451:18655): bordered capsule on transparent fill. */\n.kbm-btn-outline {\n  border: 0.5px solid var(--dsw-alias-border-l3);\n  background: transparent;\n}\n\n.kbm-btn-outline:hover:not(:disabled) {\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n\n.kbm-btn-toolbar {\n  background: var(--dsw-alias-button-tool-bar-fill);\n}\n\n.kbm-btn-toolbar:hover:not(:disabled) {\n  background: var(--dsw-alias-button-tool-bar-hover);\n}\n\n.kbm-btn-icon {\n  display: inline-flex;\n  width: 16px;\n  height: 16px;\n  align-items: center;\n  justify-content: center;\n}\n\n/* ── Input — the search field (wrap + icon + input) ─────────────────────────────── */\n.kbm-in-wrap {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  height: 32px;\n  padding: 0 8px;\n  border: 0.5px solid var(--dsw-alias-border-l4);\n  border-radius: 8px;\n  background: var(--dsw-alias-bg-layer-1);\n}\n\n.kbm-in-wrap:focus-within {\n  border-color: var(--dsw-alias-brand-primary);\n}\n\n.kbm-in-icon {\n  display: inline-flex;\n  width: 16px;\n  height: 16px;\n  align-items: center;\n  justify-content: center;\n  color: var(--dsw-alias-label-tertiary);\n}\n\n.kbm-in-input {\n  flex: 1;\n  min-width: 0;\n  border: none;\n  outline: none;\n  background: transparent;\n  font-size: 14px;\n  line-height: 22px;\n  color: var(--dsw-alias-label-primary);\n}\n\n.kbm-in-input::placeholder {\n  color: var(--dsw-alias-label-dimmed);\n}\n\n/* ── Pill — the selectable filter chips ─────────────────────────────── */\n.kbm-pill {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  height: 24px;\n  padding: 0 8px;\n  border: none;\n  border-radius: 12px;\n  font-size: 12px;\n  line-height: 18px;\n  color: var(--dsw-alias-label-secondary);\n  background: var(--dsw-alias-bg-layer-2);\n}\n\n.kbm-pill-interactive {\n  cursor: pointer;\n}\n\n.kbm-pill-interactive:hover {\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n\n.kbm-pill-active {\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-button-ghost-active-fill);\n  box-shadow: inset 0 0 0 1px var(--dsw-alias-button-ghost-active-border);\n}\n\n/* ── Tag — the read-only labels (8 tones) ─────────────────────────────── */\n/* Capsule geometry is fixed: a tag reads as one size everywhere, and only its\n * palette varies. Tone colors ride background/border/color so a render site can\n * still position the tag with its own class without touching the palette. */\n.kbm-tag {\n  display: inline-flex;\n  align-items: center;\n  border-radius: 999px;\n  corner-shape: round;\n  padding: 1px 8px;\n  font-size: 11px;\n  line-height: 17px;\n  font-weight: 500;\n  white-space: nowrap;\n}\n\n.kbm-tag[data-tone='outline'] {\n  border: 0.5px solid var(--dsw-alias-border-l4);\n  color: var(--dsw-alias-label-tertiary);\n}\n\n.kbm-tag[data-tone='solid'] {\n  background: var(--dsw-alias-label-primary);\n  color: var(--dsw-alias-bg-layer-3);\n}\n\n.kbm-tag[data-tone='neutral'] {\n  background: var(--dsw-alias-bg-module-platform);\n  color: var(--dsw-alias-label-secondary);\n}\n\n.kbm-tag[data-tone='quiet'] {\n  color: var(--dsw-alias-label-tertiary);\n}\n\n/* Status tones tint their own color for the fill, so a palette change moves\n * fill and text together and neither needs a second token. The tint is 10%,\n * except `warning`, which keeps the 12% the plugin inventory's conditional\n * tag shipped with — matching it is what makes this a pure consolidation. */\n.kbm-tag[data-tone='success'] {\n  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent);\n  color: var(--dsw-alias-state-success-primary);\n}\n\n.kbm-tag[data-tone='info'] {\n  background: color-mix(in srgb, var(--dsw-alias-state-business-primary) 10%, transparent);\n  color: var(--dsw-alias-state-business-primary);\n}\n\n.kbm-tag[data-tone='warning'] {\n  background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent);\n  color: var(--dsw-alias-state-warn-primary);\n}\n\n.kbm-tag[data-tone='danger'] {\n  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent);\n  color: var(--dsw-alias-state-error-primary);\n}\n\n/* ── StateDot — the state dots (done/warning/error/idle) ─────────────────────────────── */\n/* Ongoing blue has no alias token (state-business-primary is the 500 step,\n * not this 450) — component-level var pinned to the static scale instead. */\n.kbm-dot,\n.kbm-dot-matrix {\n  --dsh-state-ongoing: var(--dsw-static-deepseek-450);\n}\n\n/* Solid states: same-color halo via a 0.10-opacity outer layer (::before)\n * with a 6/10-scale solid core. Layer color rides currentColor set per state. */\n.kbm-dot {\n  position: relative;\n  display: inline-block;\n  flex: none;\n}\n\n.kbm-dot::before {\n  content: '';\n  position: absolute;\n  inset: 0;\n  border-radius: 50%;\n  corner-shape: round;\n  background: currentColor;\n  opacity: 0.1;\n}\n\n.kbm-dot::after {\n  content: '';\n  position: absolute;\n  inset: 20%;\n  border-radius: 50%;\n  corner-shape: round;\n  background: currentColor;\n}\n\n.kbm-dot[data-state='done'] {\n  color: var(--dsw-alias-state-success-primary);\n}\n\n.kbm-dot[data-state='warning'] {\n  color: var(--dsw-alias-state-warn-primary);\n}\n\n.kbm-dot[data-state='error'] {\n  color: var(--dsw-alias-state-error-primary);\n}\n\n/* Idle is the absence of activity, not a fourth outcome: it stays on the\n * tertiary label color so it recedes beside the three outcome colors. */\n.kbm-dot[data-state='idle'] {\n  color: var(--dsw-alias-label-tertiary);\n}\n\n/* Pixel chase: each outer cell holds a discrete brightness step (flat keyframe\n * holds, no tweening — the retro feel), peaking when the chase hits it and\n * decaying over the next three cells. Phase offsets come from per-rect\n * animation-delay (index * -125ms) set inline by the component. */\n.kbm-dot-matrix {\n  flex: none;\n  color: var(--dsh-state-ongoing);\n}\n\n.kbm-dot-cell {\n  fill: currentColor;\n  opacity: 0.15;\n  animation: kbm-dsh-state-dot-chase 1s infinite;\n}\n\n@keyframes kbm-dsh-state-dot-chase {\n  0%, 12.4% { opacity: 1; }\n  12.5%, 24.9% { opacity: 0.6; }\n  25%, 37.4% { opacity: 0.35; }\n  37.5%, 100% { opacity: 0.15; }\n}\n\n/* ── Switch — the switches ─────────────────────────────── */\n/* The on/off appearance keys off aria-checked rather than a parallel class, so\n * the visual state cannot disagree with the state assistive technology reads.\n *\n * The track is a capsule: its radius is half its height, so the corners consume\n * the whole side and the global superellipse would square the ends off against\n * the round thumb inside it. `corner-shape: round` opts the track out, the way\n * every full-round radius does. The corner-shape spec does not catch this one —\n * it recognizes 50%, 100%, and radii at or above 99px, not a radius that is\n * full-round only relative to its own box. */\n.kbm-sw {\n  box-sizing: border-box;\n  position: relative;\n  flex: 0 0 auto;\n  width: 36px;\n  height: 20px;\n  padding: 2px;\n  border: 0;\n  border-radius: 10px;\n  corner-shape: round;\n  background: var(--dsw-alias-border-l3);\n  cursor: pointer;\n}\n\n.kbm-sw[aria-checked='true'] {\n  background: var(--dsw-alias-brand-primary);\n}\n\n.kbm-sw:disabled {\n  cursor: default;\n  opacity: 0.5;\n}\n\n.kbm-sw:focus-visible {\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: 2px;\n}\n\n.kbm-sw-thumb {\n  display: block;\n  width: 16px;\n  height: 16px;\n  border-radius: 50%;\n  corner-shape: round;\n  background: var(--dsw-alias-label-primary-foreground);\n  transition: transform 120ms ease;\n}\n\n.kbm-sw[aria-checked='true'] .kbm-sw-thumb {\n  transform: translateX(16px);\n}\n\n/* ── Checkbox — the checkboxes ─────────────────────────────── */\n.kbm-ck {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  font-size: 14px;\n  line-height: 20px;\n  color: var(--dsw-alias-label-primary);\n  cursor: pointer;\n}\n\n.kbm-ck input {\n  flex: 0 0 auto;\n  width: 16px;\n  height: 16px;\n  margin: 0;\n  accent-color: var(--dsw-alias-brand-primary);\n  cursor: inherit;\n}\n\n.kbm-ck input:focus-visible {\n  outline: 2px solid var(--dsw-alias-brand-primary);\n  outline-offset: 2px;\n}\n\n.kbm-ck:has(input:disabled) {\n  cursor: default;\n  opacity: 0.5;\n}\n\n/* ── Menu — the dropdown menus (routes, sort) ─────────────────────────────── */\n.kbm-menu-root {\n  position: relative;\n  display: inline-flex;\n}\n\n/* Dropdown card (figma MenuDropdown 122:9481 / 419:16920): menu surface,\n * r12, elevation-prominent (hairline stroke in shadow), 4px inset padding. */\n.kbm-menu-list,\n.kbm-menu-submenu {\n  /* min-widths below are the design's outer card widths — include the pad. */\n  box-sizing: border-box;\n  padding: 4px;\n  display: flex;\n  flex-direction: column;\n  gap: 0;\n  border: 0;\n  border-radius: 20px;\n  background: var(--dsw-specific-menu);\n  --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);\n  box-shadow: var(--dsw-elevation-prominent);\n  /* Elevated surface: the scrollbar thumb takes the l2 elevation tokens. The\n     declaration sits on the card rather than on `.scrollable .viewport`\n     because the elevation is a property of this surface, and the custom\n     properties inherit down to whichever descendant actually scrolls (see\n     ui-theme styles/scrollbar.css for the rebinding contract). */\n  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);\n  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);\n}\n\n/* Primary card is 218 wide in the design across both hosts. */\n.kbm-menu-list {\n  position: absolute;\n  top: calc(100% + 4px);\n  left: 0;\n  z-index: 100;\n  min-width: 218px;\n  max-width: 360px;\n}\n\n/* Portal mode: fixed in the viewport, coordinates supplied inline from the\n * anchor rect (side/align resolved in JS, the in-place offset rules above\n * don't apply). Portaled lists must layer above modal overlays (z 1000) —\n * an anchor inside a dialog still expects its menu on top. */\n.kbm-menu-portal {\n  position: fixed;\n  top: auto;\n  left: auto;\n  z-index: 1100;\n}\n\n/* Open above the anchor (empty-state workspace chip: figma 122:9481). */\n.kbm-menu-sideTop {\n  top: auto;\n  bottom: calc(100% + 4px);\n}\n\n.kbm-menu-alignEnd {\n  left: auto;\n  right: 0;\n}\n\n/* Viewport fit: the card stops 12px short of the viewport's top/bottom edges\n * (24 = 2 × the portal MARGIN in Menu.tsx) and taller content scrolls inside\n * .viewport, so a pinned .footer stays visible. Menus with submenu rows skip\n * this class — the overflow clip would crop the side card, so they rely on\n * staying short. */\n.kbm-menu-scrollable {\n  max-height: calc(100vh - 24px);\n}\n\n.kbm-menu-viewport {\n  display: flex;\n  flex-direction: column;\n  min-height: 0;\n}\n\n.kbm-menu-scrollable .kbm-menu-viewport {\n  overflow-y: auto;\n}\n\n/* Pinned rows below the scroll region; l2 hairline (l1 is near-invisible on\n * the menu surface) mirrors the .separator spacing. */\n.kbm-menu-footer {\n  flex: none;\n  display: flex;\n  flex-direction: column;\n  margin-top: 4px;\n  padding-top: 4px;\n  border-top: 0.5px solid var(--dsw-alias-border-l2);\n}\n\n.kbm-menu-itemWrap {\n  position: relative;\n}\n\n/* Menu cell (figma .Menu_cell): min-h 40, r10, pad 10/8, 14/22 primary,\n * gap 8 between leading icon / label / trailing check. */\n.kbm-menu-item {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  width: 100%;\n  min-height: 40px;\n  padding: 8px 10px;\n  border: none;\n  border-radius: 10px;\n  background: transparent;\n  cursor: pointer;\n  font-size: 14px;\n  line-height: 22px;\n  color: var(--dsw-alias-label-primary);\n  text-align: left;\n}\n\n.kbm-menu-item:hover:not(:disabled) {\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n\n/* Arrow navigation moves real focus, so the row the keyboard is on carries the\n   same fill the pointer gets: the fill is the row's focus indication, and the\n   browser's default ring would double it. */\n.kbm-menu-item:focus-visible:not(:disabled) {\n  background: var(--dsw-alias-interactive-bg-hover);\n  outline: none;\n}\n\n.kbm-menu-denseList .kbm-menu-item {\n  min-height: 34px;\n  padding-block: 5px;\n}\n\n.kbm-menu-denseList .kbm-menu-label {\n  padding-block: 4px;\n}\n\n.kbm-menu-list.kbm-menu-compactList,\n.kbm-menu-submenu.kbm-menu-compactList {\n  min-width: 164px;\n  padding: 2px;\n  border-radius: 7px;\n}\n\n.kbm-menu-compactList .kbm-menu-item {\n  min-height: 26px;\n  gap: 6px;\n  padding: 3px 7px;\n  border-radius: 5px;\n  font-size: 12px;\n  line-height: 18px;\n}\n\n.kbm-menu-compactList .kbm-menu-itemIcon {\n  width: 14px;\n  height: 14px;\n}\n\n.kbm-menu-compactList .kbm-menu-separator {\n  margin: 2px;\n}\n\n.kbm-menu-compactList .kbm-menu-label {\n  padding: 4px 7px;\n  font-size: 11px;\n  line-height: 16px;\n}\n\n.kbm-menu-item:disabled {\n  opacity: 0.4;\n  cursor: not-allowed;\n}\n\n.kbm-menu-itemIcon {\n  display: inline-flex;\n  flex: none;\n  width: 16px;\n  height: 16px;\n  align-items: center;\n  justify-content: center;\n  color: var(--dsw-alias-label-tertiary);\n}\n\n.kbm-menu-itemLabel {\n  flex: 1;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.kbm-menu-check {\n  flex: none;\n  color: var(--dsw-alias-label-primary);\n}\n\n/* Selected cell keeps the plain fill (marker is the trailing check); the\n * class remains as a hook for owner-side emphasis. */\n.kbm-menu-selected {\n  background: transparent;\n}\n\n/* Fill-mode selection: the row holds the hover fill instead of a check. */\n.kbm-menu-selectedFill {\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n\n/* Destructive row: error text/icon, danger hover fill. */\n.kbm-menu-danger {\n  color: var(--dsw-alias-state-error-primary);\n}\n\n.kbm-menu-danger .kbm-menu-itemIcon {\n  color: var(--dsw-alias-state-error-primary);\n}\n\n.kbm-menu-danger:hover:not(:disabled) {\n  background: var(--dsw-alias-interactive-bg-hover-danger);\n}\n\n.kbm-menu-danger:focus-visible:not(:disabled) {\n  background: var(--dsw-alias-interactive-bg-hover-danger);\n  outline: none;\n}\n\n/* Heading row: non-interactive small grey text, padding aligned with items. */\n.kbm-menu-label {\n  padding: 8px 10px;\n  font-size: 12px;\n  line-height: 16px;\n  color: var(--dsw-alias-label-tertiary);\n}\n\n/* Separator cell (figma 122:9481): py 4 / px 2 around the hairline. */\n.kbm-menu-separator {\n  height: 0.5px;\n  margin: 4px 2px;\n  background: var(--dsw-alias-border-l1);\n}\n\n/* Nested card to the right of the parent row (figma 419:16920).\n * Bottom-aligned with the parent menu card (grows upward): itemWrap sits in\n * .list's 4px pad, so bottom: -4px matches the list's outer bottom edge.\n * Horizontal: list pad (4px) + 6px card gap = 10px past itemWrap — plain\n * `100% + 6px` collapses to ~2px between outer card edges.\n * ::before bridges the full gap so the pointer can cross without mouseLeave. */\n.kbm-menu-submenu {\n  position: absolute;\n  top: auto;\n  bottom: -4px;\n  left: calc(100% + 10px);\n  z-index: 101;\n  min-width: 163px;\n}\n\n.kbm-menu-submenu::before {\n  content: '';\n  position: absolute;\n  top: 0;\n  bottom: 0;\n  left: -10px;\n  width: 10px;\n}\n\n/* ── Modal — the detail surface ─────────────────────────────── */\n/* Full-viewport layer (figma Mask + Dialog 451:18655): mask + centered card. */\n.kbm-mdl-root {\n  position: fixed;\n  inset: 0;\n  z-index: 1000;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 24px;\n}\n\n/* User/spec mask: rgba(0,0,0,0.24) + blur(2px) via --dsw-alias-bg-mask-1 /\n   --dsw-mask-blur (light); dark theme raises mask opacity. */\n.kbm-mdl-mask {\n  position: absolute;\n  inset: 0;\n  background: var(--dsw-alias-bg-mask-1);\n  backdrop-filter: var(--dsw-mask-blur);\n}\n\n/* Dialog card: r24, elevation-prominent, layer-2 fill, pb 24. */\n.kbm-mdl-dialog {\n  position: relative;\n  z-index: 1;\n  display: flex;\n  flex-direction: column;\n  gap: 20px;\n  width: min(380px, 100%);\n  padding: 0 0 24px;\n  overflow: hidden;\n  border: 0;\n  border-radius: 24px;\n  background: var(--dsw-alias-bg-layer-2);\n  box-shadow: var(--dsw-elevation-prominent);\n}\n\n.kbm-mdl-content {\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n}\n\n/* Header row (figma Title row): pad l24/t22/r14/b12, SPACE_BETWEEN —\n * title left, close button right. */\n.kbm-mdl-header {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 22px 14px 12px 24px;\n}\n\n.kbm-mdl-title {\n  margin: 0;\n  font-size: 16px;\n  line-height: 24px;\n  font-weight: 500; /* figma wt510, rendered 500 */\n  color: var(--dsw-alias-label-primary);\n}\n\n.kbm-mdl-close {\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 28px;\n  height: 28px;\n  border: none;\n  border-radius: 8px;\n  background: transparent;\n  cursor: pointer;\n  color: var(--dsw-alias-label-secondary);\n}\n\n.kbm-mdl-close:hover {\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n\n/* Description and body share the 332px content column (24px side pads). */\n.kbm-mdl-description {\n  margin: 0;\n  padding: 0 24px;\n  font-size: 14px;\n  line-height: 22px;\n  font-weight: 400;\n  color: var(--dsw-alias-label-primary);\n}\n\n.kbm-mdl-body {\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  margin-top: 20px;\n  padding: 0 24px;\n}\n\n.kbm-mdl-footer {\n  display: flex;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 8px;\n  padding: 0 24px;\n}\n\n/* ── Tooltip — the help bubbles ─────────────────────────────── */\n.kbm-tip-bubble {\n  position: fixed;\n  z-index: 100;\n  /* Fixed-position shrink-to-fit measures only the space from `left` to the\n     viewport edge, so anchors near the right edge would wrap early;\n     max-content sizes by the label alone, capped at half the viewport. */\n  width: max-content;\n  max-width: 50vw;\n  padding: 3px 7px;\n  border-radius: 8px;\n  background: var(--dsw-alias-tooltip-bg);\n  color: var(--dsw-static-neutral-bluish-00);\n  font-size: 13px;\n  line-height: 20px;\n  white-space: pre-line;\n  /* Unbreakable tokens (URLs, paths) must not push past max-width. */\n  overflow-wrap: break-word;\n  pointer-events: none;\n  animation: kbm-tooltip-in 150ms var(--ds-ease-in-out);\n}\n\n.kbm-tip-bubble[data-side='right'] {\n  transform: translateY(-50%);\n}\n\n.kbm-tip-bubble[data-side='bottom'] {\n  transform: translateX(-50%);\n}\n\n.kbm-tip-bubble[data-side='top'] {\n  transform: translate(-50%, -100%);\n}\n\n@keyframes kbm-tooltip-in {\n  from { opacity: 0; }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .kbm-tip-bubble {\n    animation: none;\n  }\n}\n\n/* ── DisclosureRow — the expandable row (title + content side by side) ─────────────────────────────── */\n/* Shared disclosure header: [16px leading] gap 6 [title 13/24] at the default\n   size. The Settings font-size preference moves the row through the\n   body-published axis: title size follows the secondary tier\n   (--dsh-content-font-size-secondary: one step under the body — setting −1 at\n   ≤14, setting −2 above), and the row height, leading box, and glyph edge\n   shift by the body px delta so the icon keeps its optical share of the\n   line. */\n\n.kbm-dr-root {\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  min-width: 0;\n}\n\n.kbm-dr-row {\n  position: relative;\n  overflow: hidden;\n  display: flex;\n  align-items: center;\n  height: calc(24px + var(--dsh-content-font-delta, 0px));\n  min-width: 0;\n}\n\n.kbm-dr-row[data-expandable] {\n  cursor: pointer;\n}\n\n.kbm-dr-leading {\n  position: relative;\n  flex: none;\n  width: calc(16px + var(--dsh-content-font-delta, 0px));\n  height: calc(16px + var(--dsh-content-font-delta, 0px));\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  margin-right: 6px;\n  padding: 0;\n  border: none;\n  background: none;\n  color: var(--dsw-alias-label-tertiary);\n}\n\n/* Flow-row glyphs render at 14px inside the 16px box; the CSS edge overrides\n   each svg's own width/height attributes so every registered icon scales\n   without a per-callsite size prop. StateDot (its svg carries data-state)\n   stays at its fixed figma size — it is a status mark, not text furniture. */\n.kbm-dr-leading svg:not([data-state]) {\n  width: calc(14px + var(--dsh-content-font-delta, 0px));\n  height: calc(14px + var(--dsh-content-font-delta, 0px));\n}\n\nbutton.kbm-dr-leading {\n  cursor: pointer;\n}\n\n.kbm-dr-iconIdle {\n  display: inline-flex;\n  opacity: 1;\n  transition: opacity 100ms ease;\n}\n\n.kbm-dr-chevronHover {\n  position: absolute;\n  inset: 0;\n  margin: auto;\n  opacity: 0;\n  transition: opacity 100ms ease;\n}\n\n.kbm-dr-row:hover .kbm-dr-iconIdle {\n  opacity: 0;\n}\n\n.kbm-dr-row:hover .kbm-dr-chevronHover {\n  opacity: 1;\n}\n\n.kbm-dr-title {\n  flex: none;\n  font-size: var(--dsh-content-font-size-secondary, 13px);\n  line-height: calc(24px + var(--dsh-content-font-delta, 0px));\n  color: var(--dsw-alias-label-secondary);\n}"
      // ── DSH-CONTROLS:END ──

      // ── the catalogue: definition of the mock-up's fields ───────────────
      // `wire` names the `llm-pi-ai` field this control REALLY writes —
      // absent = Kybernos annotation. It is the only table that decides the badge.
      //
      // Nothing invented: the only `compat` of the mock-up that has a real
      // equivalent is reasoning (`reasoningEfforts`); S2S, Search and Structured
      // output have NO matching field on the harness side (the ~20 `compat` switches
      // talk about reasoning format, developer role, maxTokens field,
      // chat template — not about those capabilities). Marking them
      // « applied » would be a lie: they stay annotations.
      const CAPS = [
        { k: 'textIn', t: 'kb.models.f.textIn', icon: 'type', tint: '#6366f1', sec: 'input', wire: 'input.text' },
        { k: 'vision', t: 'kb.models.f.vision', icon: 'eye', tint: '#10b981', sec: 'input', wire: 'input.image' },
        { k: 'video', t: 'kb.models.f.video', icon: 'video', tint: '#ef4444', sec: 'input' },
        { k: 'audioIn', t: 'kb.models.f.audioIn', icon: 'mic', tint: '#f59e0b', sec: 'input' },
        { k: 'textOut', t: 'kb.models.f.textOut', icon: 'type', tint: '#8b5cf6', sec: 'output' },
        { k: 'tts', t: 'kb.models.f.tts', icon: 'volume', tint: '#3b82f6', sec: 'output' },
        { k: 'imageGen', t: 'kb.models.f.imageGen', icon: 'image', tint: '#ec4899', sec: 'output' },
        { k: 'videoGen', t: 'kb.models.f.videoGen', icon: 'film', tint: '#ef4444', sec: 'output' },
        { k: 'tools', t: 'kb.models.f.tools', icon: 'wrench', tint: '#f97316', sec: 'caps' },
        { k: 'search', t: 'kb.models.f.search', icon: 'globe', tint: '#14b8a6', sec: 'caps' },
        { k: 's2s', t: 'kb.models.f.s2s', icon: 'headphones', tint: '#ec4899', sec: 'caps' },
        { k: 'reasoning', t: 'kb.models.f.reasoning', icon: 'bulb', tint: '#eab308', sec: 'caps', wire: 'reasoningEfforts' },
        { k: 'structured', t: 'kb.models.f.structured', icon: 'braces', tint: '#8b5cf6', sec: 'caps' },
        { k: 'temperature', t: 'kb.models.f.temperature', icon: 'thermometer', tint: '#ef4444', sec: 'caps' },
      ]
      // KB-MX-PURE-BEGIN
      // The capability columns of the models table: nine fixed slots, always in this order, so a column reads
      // top to bottom ("which models see images?"). Every other active capability (tts, video out, structured
      // output, temperature) has no slot and is counted in a "+N" cell; text OUT is the baseline and never counted.
      const KB_MATRIX = ['textIn', 'vision', 'audioIn', 'video', 'imageGen', 'search', 'tools', 's2s', 'reasoning']
      /** `activeKeys` (the capabilities a model has) → which slots are lit and which extras are left. Pure. */
      const kbMxSlots = (activeKeys) => {
        const act = Array.isArray(activeKeys) ? activeKeys : []
        return { slots: KB_MATRIX.map((k) => act.indexOf(k) >= 0), extras: act.filter((k) => KB_MATRIX.indexOf(k) < 0 && k !== 'textOut') }
      }
      // KB-MX-PURE-END
      const TYPES = [
        { id: 'chat', t: 'kb.models.t.chat', icon: 'chat', tint: '#6366f1' },
        { id: 'embedding', t: 'kb.models.t.embedding', icon: 'layers', tint: '#10b981' },
        { id: 'image', t: 'kb.models.t.image', icon: 'image', tint: '#3b82f6' },
        { id: 'video', t: 'kb.models.t.video', icon: 'film', tint: '#ef4444' },
        { id: 'audio', t: 'kb.models.t.audio', icon: 'bars', tint: '#f59e0b' },
        { id: 'realtime', t: 'kb.models.t.realtime', icon: 'headphones', tint: '#ec4899' },
        { id: 'rerank', t: 'kb.models.t.rerank', icon: 'rerank', tint: '#14b8a6' },
        { id: 'moderation', t: 'kb.models.t.moderation', icon: 'shield', tint: '#f97316' },
      ]
      const LIMITS = [
        { k: 'context', t: 'kb.models.f.context', pretty: true, wire: 'contextWindow' },
        { k: 'inputLimit', t: 'kb.models.f.inputLimit', pretty: true },
        { k: 'outputLimit', t: 'kb.models.f.outputLimit', pretty: true, wire: 'maxTokens' },
      ]
      const PRICING = [
        { k: 'costIn', t: 'kb.models.f.costIn', unit: 'kb.models.usd' },
        { k: 'costOut', t: 'kb.models.f.costOut', unit: 'kb.models.usd' },
        { k: 'cacheRead', t: 'kb.models.f.cacheRead', unit: 'kb.models.usd' },
        { k: 'cacheWrite', t: 'kb.models.f.cacheWrite', unit: 'kb.models.usd' },
      ]
      const META = [
        { k: 'family', t: 'kb.models.f.family' },
        { k: 'knowledge', t: 'kb.models.f.knowledge', ph: 'YYYY-MM' },
        { k: 'release', t: 'kb.models.f.release', ph: 'YYYY-MM-DD' },
        { k: 'weights', t: 'kb.models.f.weights', select: true },
      ]

      // ── layer 1: what the harness knows without consulting anything ─────────────
      const BASE = {
        textIn: true, vision: false, video: false, audioIn: false, textOut: true, tts: false,
        imageGen: false, videoGen: false, tools: false, search: false, s2s: false,
        reasoning: false, structured: false, temperature: false, type: '',
        context: '', inputLimit: '', outputLimit: '',
        costIn: '', costOut: '', cacheRead: '', cacheWrite: '',
        family: '', knowledge: '', release: '', weights: '',
      }
      // ── layer 2: what a models.dev answer sets (frozen sample) ────
      const REMOTE = {
        textIn: true, vision: false, video: false, audioIn: false, textOut: true, tts: false,
        imageGen: false, videoGen: false, tools: true, s2s: false,
        reasoning: true, structured: true, temperature: true, type: 'chat',
        context: '131072', outputLimit: '32768',
        costIn: '0.15', costOut: '0.75',
        family: 'gpt-oss', knowledge: '2024-06', release: '2025-08-05', weights: 'Open',
      }
      const REMOTE_LLAMA8 = {
        textIn: true, vision: false, out: true, textOut: true, tools: true, structured: true,
        temperature: true, reasoning: false, type: 'chat',
        context: '131072', outputLimit: '8192', costIn: '0.05', costOut: '0.08',
        family: 'llama', knowledge: '2023-12', release: '2024-07-23', weights: 'Open',
      }
      const REMOTE_LLAMA70 = {
        textIn: true, textOut: true, tools: true, structured: true, temperature: true, reasoning: false,
        type: 'chat', context: '131072', outputLimit: '32768', costIn: '0.59', costOut: '0.79',
        family: 'llama', knowledge: '2023-12', release: '2024-12-06', weights: 'Open',
      }

      // ── the state: a single store, subscribed to by the local React ─────────────────
      // `live` is THE switch: false = frozen set and no write (phase with no
      // wiring), true = remotes + settings.yaml (wired phase).
      // `live` = the panel reads settings.yaml and writes through the real channels.
      // The frozen mode stays reachable (`?kybernos-models=sample`): it is what the
      // step-1 proof checks, and it never writes anything.
      const kbMSampleMode = () => {
        try { return /[?&]kybernos-models=sample/.test(String(window.location.search)) } catch (e) { return false }
      }
      const KBM = {
        live: kbMSampleMode() !== true,
        loading: false,
        writable: null,
        revision: null,
        routes: [],
        local: [],
        annotations: {},
        written: null,
        contract: null,
        hostVersion: null,
        loadError: null,
        confirmRestore: false,
        restoredNote: null,
        models: [],
        // Parked ("disabled") providers, from the host store; `parkHost` is false
        // while the host half has not been restarted: no switch is shown then.
        parked: [],
        parkHost: false,
        // The built-in providers' plugin rows, from the host half (`/providers/base`); `baseHost` is false while that
        // route is not there (an older host half, or no pluginManager): the switches stay disabled, never an error.
        baseRows: {},
        baseHost: false,
        keys: {},
        dir: {},
        ds: {},
        dsDir: [],
        dsKey: { ref: '', configured: null },
        userProviders: {},
        baseProviders: {},
        // The external scores: the global instant (to tell the freshness) and
        // the state of the background read (to start only one at a time).
        scoresAt: null,
        // The headline score of each model ("route/id" → number), read in one call for the whole list.
        scoreOf: {},
        scoreLoaded: false,
        scoresRunning: false,
        scoresAskedAt: null,
        // models.dev, read in the background: the pass in progress, and when a read last worked or failed.
        syncRunning: false,
        syncDone: 0,
        syncTotal: 0,
        syncAt: null,
        syncFailAt: null,
        // The Kybernos Cloud account, as the Cloud card read it: null = not read yet · false = disconnected · true = connected.
        cloud: null,
        listeners: new Set(),
      }
      const kbmNotify = () => { for (const fn of Array.from(KBM.listeners)) { try { fn() } catch (e) { /* abonne parti */ } } }
      const kbmUse = () => {
        const pair = React.useState(0)
        const bump = pair[1]
        React.useEffect(() => {
          const fn = () => bump((n) => n + 1)
          KBM.listeners.add(fn)
          return () => { KBM.listeners.delete(fn) }
        }, [])
        return pair[0]
      }
      const kbmModel = (key) => {
        for (const mo of KBM.models) if (mo.key === key) return mo
        return null
      }
      const kbmHas = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k)
      const kbmUnder = (mo, k) => {
        if (kbmHas(mo.baseCtl, k)) return mo.baseCtl[k]
        // Decision of 2025-09-20: models.dev's value is shown AS SOON AS
        // the sheet is there, even if the synchronisation is not yet confirmed —
        // `kbmPending` marks it « filled in, not yet applied ».
        if (mo.remote[k] !== undefined) return mo.remote[k]
        return KBM.live === true ? '' : BASE[k]
      }
      /** Filled in by models.dev, not yet confirmed by the synchronisation. */
      const kbmPending = (mo, k) => kbmIsOv(mo, k) !== true && mo.synced !== true && mo.remote[k] !== undefined
      const kbmVal = (mo, k) => (kbmHas(mo.ov, k) ? mo.ov[k] : kbmUnder(mo, k))
      const kbmIsOv = (mo, k) => kbmHas(mo.ov, k)
      const kbmIsSync = (mo, k) => kbmIsOv(mo, k) !== true && mo.synced === true && mo.remote[k] !== undefined
      const kbmCountOv = (mo) => Object.keys(mo.ov).length
      /** A control applied to the harness, or a mere Kybernos annotation. */
      const kbmWireOf = (k) => {
        // The display name is an applied field, even though it lives in the model's
        // line and not in a section (`llm-pi-ai` → `modelOverrides.<id>.name`).
        if (k === 'name') return 'name'
        for (const c of CAPS) if (c.k === k && c.wire !== undefined) return c.wire
        for (const f of LIMITS) if (f.k === k && f.wire !== undefined) return f.wire
        return null
      }
      const kbmIsWired = (k) => kbmWireOf(k) !== null
      /** The split announced in the panel's foot — computed, never written.
       *  Six REAL fields (name, text input, image input, reasoningEfforts,
       *  contextWindow, maxTokens); every other control of the mock-up
       *  is a local annotation. */
      const kbmCounts = () => {
        let note = 0
        const bump = (k) => { if (kbmIsWired(k) !== true) note += 1 }
        for (const c of CAPS) bump(c.k)
        bump('type')
        for (const f of LIMITS) bump(f.k)
        for (const f of PRICING) bump(f.k)
        for (const f of META) bump(f.k)
        return { wired: 6, note }
      }

      // ── writes: the value goes to memory first, then through the real channel ─────
      // Phase with no wiring: nothing leaves the page. Wired phase: the `wire`
      // fields go through `remote.settings.mutate` (settings.yaml, validated by
      // the service), the others through the plugin's annotations file.
      const kbmSave = (mo, k, v, ifRefused) => {
        if (KBM.live !== true) return true
        // Optimistic: the screen follows the gesture, the real channel (settings.yaml or
        // annotations file) answers afterwards; a refusal lands in
        // `mo.error` and stays shown on the row. `ifRefused` (optional) is called when the channel
        // refused, to take back what the screen showed on trust.
        Promise.resolve(kbMPersist(mo, k, v))
          .then((ok) => { if (ok === false && typeof ifRefused === 'function') ifRefused() })
          .catch(() => { /* kbMPersist never rejects */ })
        return true
      }
      /** The refusal that belongs to field `k` (drawn under it, inside the sheet), or null. It stays attached only while it is still
       *  the model's current message: a later error of another kind is drawn at the top of the sheet instead (A3-10). */
      const kbmFieldError = (mo, k) => (mo.error !== null && mo.error !== undefined && mo.errorAt !== null && mo.errorAt !== undefined && mo.errorAt.k === k && mo.errorAt.text === mo.error ? mo.error : null)
      const kbmFieldOwned = (mo) => mo.error !== null && mo.error !== undefined && mo.errorAt !== null && mo.errorAt !== undefined && mo.errorAt.text === mo.error
      const kbmSet = (mo, k, v) => {
        const had = Object.prototype.hasOwnProperty.call(mo.ov, k)
        const previous = mo.ov[k]
        const next = Object.assign({}, mo.ov)
        if (v === kbmUnder(mo, k)) delete next[k]
        else next[k] = v
        mo.ov = next
        // Cleared BEFORE saving: a refusal sets it again, and it used to be wiped right after (the write is refused
        // synchronously for a value that cannot be translated), so the user never saw why nothing changed.
        mo.error = null
        const takeBack = () => {
          const back = Object.assign({}, mo.ov)
          if (had) back[k] = previous
          else delete back[k]
          mo.ov = back
          kbmNotify()
        }
        if (kbmSave(mo, k, v, takeBack) !== true) { mo.error = m('kb.models.error'); kbmNotify(); return false }
        kbmNotify()
        return true
      }
      const kbmRevert = (mo, k) => {
        const next = Object.assign({}, mo.ov)
        delete next[k]
        mo.ov = next
        kbmSave(mo, k, null)
        kbmNotify()
      }
      const kbmClear = (mo) => {
        for (const k of Object.keys(mo.ov)) kbmSave(mo, k, null)
        mo.ov = {}
        kbmNotify()
      }
      // « Restore defaults » = erase ALL the overrides, not the models.dev
      // values: it is exactly the mock-up's `clearOverrides`, and it
      // leaves the prefilled catalogue intact (the sync is not run again).
      // In real mode it is a WIDE write (every override of every
      // model): two clicks, and the number of overrides removed is shown.
      const kbmRestoreAll = () => {
        if (KBM.live === true && KBM.confirmRestore !== true) {
          KBM.confirmRestore = true
          kbmNotify()
          setTimeout(() => { KBM.confirmRestore = false; kbmNotify() }, 8000)
          return
        }
        KBM.confirmRestore = false
        let n = 0
        for (const mo of KBM.models) {
          n += Object.keys(mo.ov).length
          kbmClear(mo)
        }
        KBM.restoredNote = KBM.live === true ? String(n) : null
        kbmNotify()
      }
      const kbmOpen = (key) => {
        const mo = kbmModel(key)
        if (mo === null) return
        mo.open = mo.open !== true
        kbmNotify()
        // Opening the sheet is asking what it will show: the notes
        // arrive after the render, never before (no screen waits for the network).
        if (mo.open === true && mo.scores === undefined && KBM.live === true) {
          kbMScoresLoad(mo, false).catch(() => { /* notes best-effort */ })
        }
      }
      const kbmRename = (mo, value) => {
        mo.name = value
        // The display name IS an applied field (`name`): it follows the same channel.
        if (mo.live === true || KBM.live === true) kbmSet(mo, 'name', value)
        kbmNotify()
      }
      const kbmRemove = (key) => {
        const mo = kbmModel(key)
        if (mo === null) return
        if (KBM.live !== true || mo.kind === 'local') {
          KBM.models = KBM.models.filter((x) => x.key !== key)
          kbmNotify()
          return
        }
        // In real mode, a DECLARED model does not disappear from here: settings.yaml
        // serves it. The trash therefore erases its local annotations and SAYS so —
        // a line that comes back after a reload would be a lie.
        const k2 = kbMKey(mo)
        if (k2 === null) return
        Promise.resolve(kbMAnnotations(k2, null)).then(() => {
          const next = {}
          for (const k of Object.keys(mo.ov)) if (kbmIsWired(k) === true) next[k] = mo.ov[k]
          mo.ov = next
          mo.error = m('kb.models.remove.note')
          kbmNotify()
        }).catch((e) => {
          mo.error = m('kb.models.error.reseau') + sep() + String(e && e.message ? e.message : e)
          kbmNotify()
        })
      }
      /** Synchronisation: when frozen the sample is replayed; in real mode the
       *  host's models.dev index is read (one request, answers cached). */
      const kbmSync = (key) => {
        const mo = kbmModel(key)
        if (mo === null || mo.loading === true || mo.kind === 'creation') return
        if (KBM.live !== true) {
          mo.loading = true
          kbmNotify()
          setTimeout(() => {
            const current = kbmModel(key)
            if (current === null) return
            current.loading = false
            current.synced = true
            current.remote = Object.assign({}, REMOTE, current.remoteSeed || {})
            kbmNotify()
          }, 1100)
          return
        }
        // Synchronising a row ALSO triggers the read of the two
        // score catalogues — in the background, once for all the
        // rows — then re-reads this model's notes.
        kbMScoresRefresh(false)
        Promise.resolve(kbMSyncLive(mo)).then(() => kbMScoresLoad(mo, false)).catch(() => { /* notes best-effort */ })
      }
      const kbmMakeModel = (src, key) => ({
        key: key,
        route: src.route, id: src.id, name: src.name,
        kind: src.kind === undefined ? 'sample' : src.kind,
        index: src.index === undefined ? -1 : src.index,
        raw: Object.assign({}, src.raw || {}),
        defaultInput: Array.isArray(src.defaultInput) ? src.defaultInput.slice() : null,
        userModels: Array.isArray(src.userModels) ? src.userModels : null,
        baseCtl: Object.assign({}, src.baseCtl || {}),
        open: src.open === true, synced: src.synced === true, loading: false,
        remote: Object.assign({}, src.remote || {}), remoteSeed: src.remoteSeed || null, ov: Object.assign({}, src.ov || {}),
        error: null,
      })

      // ── phase with no wiring: the mock-up's frozen set ───────────────────
      const SAMPLE = [
        { route: 'groq', id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B', open: false, synced: true, remote: Object.assign({}, BASE, REMOTE_LLAMA8), ov: {} },
        { route: 'groq', id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B', open: false, synced: true, remote: Object.assign({}, BASE, REMOTE_LLAMA70), ov: {} },
        { route: 'openai', id: 'openai/gpt-oss-120b', name: 'GPT OSS 120B', open: true, synced: true, remote: Object.assign({}, BASE, REMOTE), ov: { search: true, context: '65536' } },
        { route: 'openai', id: 'openai/gpt-oss-20b', name: 'GPT OSS 20B', open: false, synced: false, remote: {}, ov: {} },
      ]
      // The frozen set only exists OUTSIDE real mode: in real mode the panel starts
      // empty, reads settings.yaml, and never invents a line.
      if (KBM.live !== true) KBM.models = SAMPLE.map((s, i) => kbmMakeModel(s, 'ech-' + String(i + 1)))

      // ── rendering: the mock-up's building blocks ───────────────────────────────
      // KB-CAP-PURE-BEGIN
      // ── a context size as a short label ──
      // K is 1 000 and M is 1 000 000 on the way in (kbDsParseCapacity: "256K" is 256000) and on the way out, so a label
      // reads back as itself: 256000 is "256K", and 262144 is "262.1K", never "256K" (typed back, that would be 256000).
      // The exact count goes in the tooltip (kbCapExact). It used to read a multiple of 1024 as binary: 256000 showed
      // "250K" and 128000 "125K" (A3-11). Pure.
      const kbCapLabel = (v) => {
        const n = Number(v)
        if (v === '' || v === null || v === undefined || Number.isFinite(n) !== true || n <= 0) return ''
        const one = (x) => String(Math.round(x * 10) / 10)
        if (n >= 999950) return one(n / 1e6) + 'M'
        if (n >= 1000) return one(n / 1e3) + 'K'
        return String(n)
      }
      /** "262,144" — the exact count behind a label, or '' when there is none. Pure. */
      const kbCapExact = (v) => {
        const n = Number(v)
        return v !== '' && v !== null && v !== undefined && Number.isFinite(n) && n > 0 ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : ''
      }
      // KB-CAP-PURE-END
      const pretty = kbCapLabel
      const Dot = (props) => h('span', { className: 'kbmp-dot ' + (props.src === 'ov' ? 'ov' : 'sync'), title: m(props.src === 'ov' ? 'kb.models.ov.src' : 'kb.models.sync.src') })
      /** « Applied to the harness » or « Kybernos annotation » marker. */
      const Mark = (props) => h('span', {
        className: 'kbm-mark' + (props.wire === true ? ' wire' : ''),
        title: m(props.wire === true ? 'kb.models.mark.wire' : 'kb.models.mark.note'),
        'data-kbm': props.wire === true ? 'mark-wire' : 'mark-note',
      }, Ic(props.wire === true ? 'link' : 'tag', 12))

      /** The kit's tooltip: an anchor (children) + a `kbm-tip-bubble` bubble
       *  revealed on hover and on keyboard focus. The native `title` waits
       *  a second and gets lost in the GUI; the kit's bubble is immediate,
       *  styled like the rest, and readable in the check screenshots. */
      const Tip = (props) => h('span', { className: 'kbm-tipwrap' },
        props.children,
        props.text != null && props.text !== ''
          ? h('span', { className: 'kbm-tip kbm-tip-bubble', role: 'tooltip' }, props.text)
          : null)

      const Chip = (props) => {
        const mo = props.mo
        const def = props.def
        const on = kbmVal(mo, def.k) === true
        const ov = kbmIsOv(mo, def.k)
        const sy = kbmIsSync(mo, def.k)
        // Icon only + the kit's tooltip: the sheet gains the width of the label
        // on every chip (14 capabilities + 8 types), the full label lives
        // in the bubble and the aria-label — same contract as the rows'
        // icons. (The native `title` waits ~1 s and gets lost in the GUI.)
        const src = ov === true ? m('kb.models.ov.src') : (sy === true ? m('kb.models.sync.src') : null)
        const tip = m(def.t) + ' — ' + (src !== null
          ? src
          : (def.wire === undefined ? m('kb.models.mark.note') : m('kb.models.mark.wire')))
        return h(Tip, { text: tip },
          h('button', {
            type: 'button', role: 'switch', 'aria-checked': on === true,
            className: 'kbm-chip' + (on === true ? ' on' : ''),
            'aria-label': tip,
            'data-kbm': 'chip-' + def.k,
            onClick: () => kbmSet(mo, def.k, on !== true),
          },
          h('span', { className: 'kbm-ico', style: (on === true || def.tint === undefined) ? undefined : { color: def.tint } }, Ic(def.icon, 16)),
          (ov === true || sy === true) ? h(Dot, { src: ov === true ? 'ov' : 'sync', key: 'dot' }) : null))
      }

      const TypeChip = (props) => {
        const mo = props.mo
        const def = props.def
        const on = String(kbmVal(mo, 'type')) === def.id
        const ov = kbmIsOv(mo, 'type')
        const sy = kbmIsSync(mo, 'type')
        const src = ov === true ? m('kb.models.ov.src') : (sy === true ? m('kb.models.sync.src') : null)
        const tip = m(def.t) + (on === true && src !== null ? ' — ' + src : '')
        return h(Tip, { text: tip },
          h('button', {
            type: 'button', 'aria-pressed': on,
            className: 'kbm-chip kbm-type' + (on === true ? ' on' : ''), 'data-kbm': 'type-' + def.id,
            'aria-label': tip,
            onClick: () => kbmSet(mo, 'type', def.id),
          },
          h('span', { className: 'kbm-ico', style: (on === true || def.tint === undefined) ? undefined : { color: def.tint } }, Ic(def.icon, 16)),
          (on === true && (ov === true || sy === true)) ? h(Dot, { src: ov === true ? 'ov' : 'sync', key: 'dot' }) : null))
      }

      /** In real mode, a text field keeps its typing local and only writes
       *  settings.yaml on blur (or Enter): not one write per character,
       *  no invalid intermediate state in the file. */
      const useDraft = (value, commit) => {
        const pair = React.useState(null)
        const draft = pair[0]
        const setDraft = pair[1]
        if (KBM.live !== true) return { value: value, onChange: (e) => commit(e.target.value) }
        return {
          value: draft === null ? value : draft,
          onChange: (e) => setDraft(e.target.value),
          onBlur: () => {
            if (draft === null) return
            setDraft(null)
            if (draft !== value) commit(draft)
          },
          onKeyDown: (e) => { if (e.key === 'Enter') e.currentTarget.blur() },
        }
      }

      const Field = (props) => {
        const mo = props.mo
        const def = props.def
        const raw = kbmVal(mo, def.k)
        const value = raw === null || raw === undefined ? '' : String(raw)
        const ov = kbmIsOv(mo, def.k)
        const sy = kbmIsSync(mo, def.k)
        const under = kbmUnder(mo, def.k)
        const underText = under === null || under === undefined ? '' : String(under)
        // At the real level, « clear » means REMOVE the key from settings.yaml:
        // the label says so, because the value that disappears may be the
        // user's (the harness then falls back on the catalogue).
        const revertLabel = underText === ''
          ? (KBM.live === true ? m('kb.models.clearfield.live') : m('kb.models.clearfield'))
          : m('kb.models.revert', { v: underText })
        const suffix = def.pretty === true ? pretty(value) : (def.unit === undefined ? '' : m(def.unit))
        const inputId = 'kbm-f-' + mo.key + '-' + def.k
        return h('div', { className: 'kbm-field' },
          h('div', { className: 'kbm-fieldhead' },
            h('div', { className: 'kbm-flabel' },
              h('label', { htmlFor: inputId }, m(def.t)),
              sy === true ? h(Dot, { src: 'sync' }) : (ov === true ? h(Dot, { src: 'ov' }) : null),
              h(Mark, { wire: def.wire !== undefined })),
            ov === true ? h('button', {
              type: 'button', className: 'kbm-revert', title: revertLabel, 'aria-label': revertLabel,
              'data-kbm': 'revert-' + def.k, onClick: () => kbmRevert(mo, def.k),
            }, Ic('revert', 13)) : null),
          h('div', { className: 'kbm-fbody' },
            def.select === true
              ? h('select', {
                id: inputId, className: 'kbm-finput' + (ov === true ? ' ov' : ''), value: value,
                'data-kbm': 'field-' + def.k,
                onChange: (e) => kbmSet(mo, def.k, e.target.value),
              },
              h('option', { value: '' }, m('kb.models.w.unknown')),
              h('option', { value: 'Open' }, m('kb.models.w.open')),
              h('option', { value: 'Closed' }, m('kb.models.w.closed')))
              : h('input', Object.assign({
                id: inputId, className: 'kbm-finput' + (ov === true ? ' ov' : ''), value: value,
                placeholder: def.ph === undefined ? '—' : def.ph, 'data-kbm': 'field-' + def.k,
              }, useDraft(value, (v) => kbmSet(mo, def.k, v)))),
            suffix === '' ? null : h('span', { className: 'kbm-suffix', title: def.pretty === true && kbCapExact(value) !== '' ? kbCapExact(value) : undefined }, suffix)),
          kbmFieldError(mo, def.k) !== null ? h('div', { className: 'kbm-ferr', 'data-kbm': 'field-error', role: 'alert' }, kbmFieldError(mo, def.k)) : null)
      }

      // ── external notes: what the two catalogues say about THIS model ────
      // Rendered READ-ONLY. Nothing here is a harness field nor a
      // Kybernos annotation: so there is no override pill, no
      // wiring marker, no way back — the value and its provenance,
      // and nothing else. A number without provenance is a number that lies.
      const kbNum = (v, dec) => {
        const n = Number(v)
        if (isFinite(n) !== true) return '—'
        const s = n.toFixed(dec === undefined ? 1 : dec)
        return kbIsFr() ? s.replace('.', ',') : s
      }
      /** AA publishes its evaluations as a fraction (0.5185) and its indices as points
       *  (−5.3): the percentage is rendered for the former, the point for the
       *  latter — an index is never converted into a percentage. */
      const kbEval = (v) => {
        const n = Number(v)
        if (isFinite(n) !== true) return '—'
        return n >= 0 && n <= 1 ? kbNum(n * 100, 1) + ' %' : kbNum(n, 1)
      }
      const kbDate = (at) => {
        const d = new Date(Number(at))
        if (isFinite(d.getTime()) !== true) return '—'
        const p = (x) => (x < 10 ? '0' + String(x) : String(x))
        return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + 'h' + p(d.getMinutes())
      }
      const kbMethod = (meth) => m('kb.models.scores.method', { m: m('kb.models.scores.method.' + String(meth === undefined || meth === null ? 'slug' : meth)) })
      /** The evaluations shown, in reading order. */
      const AA_SHOW = ['scicode', 'terminalBench40', 'terminalBench21', 'terminalbenchHard', 'hle', 'gpqa', 'mmmuPro', 'lcr', 'critpt', 'tau2', 'tauBanking', 'ifbench', 'gdpvalNormalized', 'analystAgent', 'apexAgents', 'itbenchSre', 'omniscience']
      /** BenchLM's categories, in order. */
      const BL_SHOW = ['coding', 'agentic', 'reasoning', 'knowledge', 'multimodalGrounded', 'instructionFollowing', 'multilingual', 'math', 'external']

      const ScoreLine = (props) => h('span', { className: 'kbm-sc-it' },
        // The label is sometimes long (« Terminal-Bench 4.0 »): the cell cuts it
        // rather than bend the grid, and the tooltip gives it whole.
        h('span', { className: 'kbm-sc-l', title: props.label }, props.label),
        h('span', { className: 'kbm-sc-v' }, props.value))

      const ScoreAa = (props) => {
        const m2 = props.mo.scores.aa
        const e = m2.entry
        const labels = props.labels === undefined || props.labels === null ? {} : props.labels
        const items = []
        for (const k of AA_SHOW) {
          const v = e[k]
          if (v === null || v === undefined) continue
          const l = labels[k]
          items.push({ k: k, label: l === undefined || l.name === null ? k : l.name, value: kbEval(v) })
        }
        const prix = []
        if (e.price1mInputTokens !== undefined || e.price1mOutputTokens !== undefined) {
          prix.push(m('kb.models.scores.price', { a: kbNum(e.price1mInputTokens, 2), b: kbNum(e.price1mOutputTokens, 2) }))
        }
        if (e.medianOutputTokensPerSecond !== undefined) prix.push(m('kb.models.scores.tok', { n: kbNum(e.medianOutputTokensPerSecond, 0) }))
        if (e.medianTimeToFirstTokenSeconds !== undefined) prix.push(m('kb.models.scores.ttft', { n: kbNum(e.medianTimeToFirstTokenSeconds, 2) }))
        return h('div', { className: 'kbm-sc', 'data-kbm': 'score-aa' },
          h('div', { className: 'kbm-sc-h' },
            h('a', { className: 'kbm-sc-src', href: 'https://artificialanalysis.ai/models/' + encodeURIComponent(m2.slug), target: '_blank', rel: 'noreferrer' },
              h('span', null, 'Artificial Analysis'), Ic('external', 12)),
            m2.method === 'slug' ? null : h('span', { className: 'kbm-sc-warn' }, kbMethod(m2.method))),
          h('div', { className: 'kbm-sc-main' },
            h('span', { className: 'kbm-sc-big' }, kbNum(e.intelligenceIndex, 1)),
            h('span', { className: 'kbm-sc-biglab' }, m('kb.models.scores.intelligence') + (e.intelligenceIndexIsEstimated === true ? ' · ' + m('kb.models.scores.estimated') : ''))),
          items.length === 0 ? null : h('div', { className: 'kbm-sc-vals' }, items.map((it) => h(ScoreLine, { key: it.k, label: it.label, value: it.value }))),
          prix.length === 0 ? null : h('div', { className: 'kbm-sc-foot' }, prix.join(' · ')))
      }

      const ScoreBl = (props) => {
        const m2 = props.mo.scores.benchlm
        const e = m2.entry
        const cats = e.verifiedCategories !== null && e.verifiedCategories !== undefined ? e.verifiedCategories : (e.categories === null || e.categories === undefined ? {} : e.categories)
        const items = []
        for (const k of BL_SHOW) {
          const v = cats[k]
          if (v === null || v === undefined) continue
          items.push({ k: k, label: m('kb.models.cat.' + k), value: kbNum(v, 1) })
        }
        const provisoire = e.displayScore === null || e.displayScore === undefined
        const grande = provisoire ? e.provisionalDisplayScore : e.displayScore
        const cov = e.coverage === null || e.coverage === undefined ? null : e.coverage
        const pied = []
        if (e.verifiedDisplayScore !== null && e.verifiedDisplayScore !== undefined) pied.push(m('kb.models.scores.verified') + ' ' + kbNum(e.verifiedDisplayScore, 1))
        if (cov !== null && cov.trustedBenchmarkCount !== undefined) {
          pied.push(m('kb.models.scores.coverage', { n: cov.trustedBenchmarkCount, m: cov.rankableBenchmarkCount, c: cov.scoreConfidence }))
        }
        const lien = typeof e.url === 'string' && e.url.length > 0 ? e.url : 'https://benchlm.ai/models/' + encodeURIComponent(m2.slug)
        return h('div', { className: 'kbm-sc', 'data-kbm': 'score-benchlm' },
          h('div', { className: 'kbm-sc-h' },
            h('a', { className: 'kbm-sc-src', href: lien, target: '_blank', rel: 'noreferrer' },
              h('span', null, 'BenchLM'), Ic('external', 12)),
            h('span', { className: 'kbm-sc-lic' }, 'Cc by-nc 4.0'),
            m2.method === 'slug' ? null : h('span', { className: 'kbm-sc-warn' }, kbMethod(m2.method))),
          h('div', { className: 'kbm-sc-main' },
            h('span', { className: 'kbm-sc-big' + (grande === null || grande === undefined ? ' vide' : '') }, kbNum(grande, 1)),
            h('span', { className: 'kbm-sc-biglab' },
              m('kb.models.scores.overall')
              + (provisoire && grande !== null && grande !== undefined ? ' · ' + m('kb.models.scores.provisional') : '')
              + ' · ' + (e.overallRank === null || e.overallRank === undefined ? m('kb.models.scores.unranked') : m('kb.models.scores.rank', { n: e.overallRank })))),
          items.length === 0 ? null : h('div', { className: 'kbm-sc-vals' }, items.map((it) => h(ScoreLine, { key: it.k, label: it.label, value: it.value }))),
          pied.length === 0 ? null : h('div', { className: 'kbm-sc-foot' }, pied.join(' · ')))
      }

      const Scores = (props) => {
        const mo = props.mo
        const sc = mo.scores
        if (sc === null || sc === undefined) {
          const mot = mo.scoresLoading === true
            ? m('kb.models.scores.loading')
            : (mo.scoresFailed === true ? m('kb.models.scores.failed') : m('kb.models.scores.empty'))
          // The state CARRIES its name in the DOM: « being read » is not
          // « no score », and a check that waits for the absence must be able to
          // tell them apart — the old single attribute confused them and turned
          // green a read still in flight.
          const etat = mo.scoresLoading === true ? 'scores-loading' : (mo.scoresFailed === true ? 'scores-failed' : 'scores-idle')
          return h('div', { className: 'kbm-scwrap', 'data-kbm': etat },
            h('div', { className: 'kbm-note' }, mot))
        }
        const aa = sc.aa === null || sc.aa === undefined ? null : sc.aa
        const bl = sc.benchlm === null || sc.benchlm === undefined ? null : sc.benchlm
        const vide = aa === null && bl === null
        return h('div', { className: 'kbm-scwrap', 'data-kbm': 'scores' },
          vide ? h('div', { className: 'kbm-note kbm-sc-empty' }, m('kb.models.scores.empty')) : null,
          vide ? null : h('div', { className: 'kbm-sccards' },
            aa === null ? null : h(ScoreAa, { mo: mo, labels: sc.labels }),
            bl === null ? null : h(ScoreBl, { mo: mo, labels: sc.labels })),
          h('div', { className: 'kbm-note' }, m('kb.models.scores.note')),
          h('div', { className: 'kbm-scmeta' },
            sc.at === null || sc.at === undefined ? null
              : h('span', { className: 'kbm-sc-date' }, m('kb.models.scores.stale', { d: kbDate(sc.at) }) + (sc.stale === true ? ' · ' + m('kb.models.scores.old') : '')),
            h('button', { type: 'button', className: 'kbm-link', 'data-kbm': 'scores-reload', disabled: mo.scoresLoading === true, onClick: () => kbMScoresLoad(mo, true) },
              Ic('refresh', 13), h('span', null, m('kb.models.scores.reload'))),
            h('button', { type: 'button', className: 'kbm-link', 'data-kbm': 'scores-refresh', disabled: KBM.scoresRunning === true, onClick: () => { kbMScoresRefresh(true).then(() => kbMScoresLoad(mo, true)) } },
              Ic('download', 13), h('span', null, KBM.scoresRunning === true ? m('kb.models.scores.refreshing') : m('kb.models.scores.reload.all')))))
      }

      const Section = (props) => h('div', { className: 'kbm-sec', 'data-kbm': 'section-' + props.id },
        h('div', { className: 'kbm-seclab' },
          h('div', null, m(props.label)),
          props.hint === undefined ? null : h('div', { className: 'kbm-sechint' }, props.hint),
          props.aside === undefined ? null : props.aside),
        h('div', { className: (props.wrap === true ? 'kbm-chips' : 'kbm-grid') + (props.wide === true ? ' wide' : '') }, props.children))

      const Details = (props) => {
        const mo = props.mo
        const nOv = kbmCountOv(mo)
        const nRemote = Object.keys(mo.remote).length
        const kept = Object.keys(mo.ov).filter((k) => mo.remote[k] !== undefined).length
        let statusText = m('kb.models.status.idle')
        let statusIcon = 'info'
        let statusClass = 'idle'
        if (mo.loading === true) { statusText = m('kb.models.status.loading', { id: mo.id }); statusIcon = 'clock'; statusClass = 'loading' }
        else if (mo.synced === true) {
          statusText = m('kb.models.status.matched', { id: mo.id, n: nRemote })
            + (mo.stale === true ? ' · ' + m('kb.models.status.stale') : '')
            + (kept > 0 ? ' · ' + m('kb.models.status.kept', { n: kept }) : '')
          statusIcon = 'check'
          statusClass = 'ok'
        }
        const syncLabel = mo.loading === true ? m('kb.models.fetching') : (mo.synced === true ? m('kb.models.resync') : m('kb.models.sync'))
        const bySec = (sec) => CAPS.filter((c) => c.sec === sec)
        return h('div', { className: 'kbm-details', 'data-kbm': 'details' },
          h('div', { className: 'kbm-dhead' },
            h('div', { className: 'kbm-dtitle' }, m('kb.models.details')),
            h('div', { className: 'kbm-dacts' },
              nOv > 0 ? h('button', { type: 'button', className: 'kbm-link', 'data-kbm': 'clear', onClick: () => kbmClear(mo) },
                m(nOv > 1 ? 'kb.models.clearN' : 'kb.models.clear1', { n: nOv })) : null,
              h('a', { className: 'kbm-link', href: 'https://models.dev/', target: '_blank', rel: 'noreferrer', 'data-kbm': 'openmd' },
                m('kb.models.openmd'), Ic('external', 13)),
              h('button', { type: 'button', className: 'kbm-link kbm-primary', 'data-kbm': 'sync', disabled: mo.loading === true, onClick: () => kbmSync(mo.key) },
                Ic(mo.synced === true || mo.loading === true ? 'refresh' : 'download', 14),
                h('span', null, syncLabel)))),
          h('div', { className: 'kbm-status' },
            h('span', { className: 'kbm-statusline kbm-' + statusClass, 'data-kbm': 'status' }, Ic(statusIcon, 14), h('span', null, statusText)),
            h('span', { className: 'kbm-legend' },
              h('span', { className: 'kbm-it' }, h(Dot, { src: 'sync' }), m('kb.models.legend.sync')),
              h('span', { className: 'kbm-it' }, h(Dot, { src: 'ov' }), m('kb.models.legend.ov')))),
          h('div', { className: 'kbm-secs' },
            h(Section, { id: 'input', label: 'kb.models.sec.input', wrap: true }, bySec('input').map((c) => h(Chip, { mo: mo, def: c, key: c.k }))),
            KBM.live === true && mo.baseCtl.__inputImplicite !== undefined
              ? h('div', { className: 'kbm-note', 'data-kbm': 'input-implicite' }, mo.baseCtl.__inputImplicite === 'route' ? m('kb.models.input.implicite.route') : m('kb.models.input.implicite.defaut'))
              : null,
            h(Section, { id: 'output', label: 'kb.models.sec.output', wrap: true }, bySec('output').map((c) => h(Chip, { mo: mo, def: c, key: c.k }))),
            h(Section, { id: 'caps', label: 'kb.models.sec.caps', wrap: true }, bySec('caps').map((c) => h(Chip, { mo: mo, def: c, key: c.k }))),
            h(Section, {
              id: 'type', label: 'kb.models.sec.type', wrap: true,
              // The name of the type comes from models.dev: when it is overridden, the
              // return label says WHAT it goes back to, as in the mock-up.
              aside: kbmIsOv(mo, 'type') === true
                ? h('button', {
                  type: 'button', className: 'kbm-minirevert', 'data-kbm': 'revert-type',
                  title: kbmUnder(mo, 'type') === '' ? m('kb.models.clearfield') : m('kb.models.revert', { v: kbmUnder(mo, 'type') }),
                  onClick: () => kbmRevert(mo, 'type'),
                }, kbmUnder(mo, 'type') === '' ? m('kb.models.clearfield') : m('kb.models.revert', { v: kbmUnder(mo, 'type') }))
                : null,
            }, TYPES.map((t) => h(TypeChip, { mo: mo, def: t, key: t.id }))),
            h('div', { className: 'kbm-note' }, m('kb.models.note.type')),
            h('div', { className: 'kbm-sep' }),
            h(Section, { id: 'limits', label: 'kb.models.sec.limits' }, LIMITS.map((f) => h(Field, { mo: mo, def: f, key: f.k }))),
            h(Section, { id: 'pricing', label: 'kb.models.sec.pricing', hint: m('kb.models.pricing.unit'), wide: true }, PRICING.map((f) => h(Field, { mo: mo, def: f, key: f.k }))),
            h(Section, { id: 'meta', label: 'kb.models.sec.meta', wide: true }, META.map((f) => h(Field, { mo: mo, def: f, key: f.k }))),
            h('div', { className: 'kbm-sep' }),
            // The notes come from TWO public pages, not from the harness: they
            // are neither editable nor marked, and the section says so.
            h(Section, { id: 'scores', label: 'kb.models.sec.scores', hint: m('kb.models.scores.hint'), wide: true },
              h(Scores, { mo: mo })),
            h('div', { className: 'kbm-note kbm-wirenote' }, m('kb.models.wire.note'))))
      }

      // ══ THE WIRED SCREEN ═════════════════════════════════════════════════════
      // The mock-up as it is wired: the mock-up's two tabs
      // (Providers first — the decision), the dense list and its filter, and
      // the editor that the arrow opens in a dialog. The `data-kbm` hooks do not
      // change: the contract of the two levels is the same, only the screen
      // changes. The screen state (tab, search, filters, sort) is not persisted
      // and writes nothing.

      const UI = { tab: 'providers', tier: 'all', use: 'any', mtier: 'all', q: '', pq: '', prov: 'all', type: 'all', statut: 'any', tri: 'name', score: 'any', caps: {}, menu: null, page: 1, edit: null, showDown: false }
      // Changing a filter (or a tab) goes back to the first page: staying on
      // a page that no longer exists would show an empty list.
      const uiSet = (k, v) => { UI[k] = v; if (k !== 'page') UI.page = 1; kbmNotify() }
      const uiCap = (k) => { UI.caps[k] = UI.caps[k] !== true; UI.page = 1; kbmNotify() }
      /** The provider a model is shown under: its route, or the provider a companion route (its custom models) belongs to. */
      const kbProvOf = (route) => { const parent = kbCompanionOf(route, KBM.routes.concat(KBM.parked.map((x) => x.slug))); return parent === null ? route : parent }
      /** The routes that are providers: all but the companion routes (a provider's custom models). */
      const kbProvRoutes = () => { const known = KBM.routes.concat(KBM.parked.map((x) => x.slug)); return KBM.routes.filter((r) => kbCompanionOf(r, known) === null) }
      const uiProvs = () => {
        const out = []
        for (const mo of KBM.models) { const r = kbProvOf(mo.route); if (r !== '' && out.indexOf(r) < 0) out.push(r) }
        return out
      }
      const uiReset = () => {
        UI.q = ''
        UI.prov = 'all'
        UI.type = 'all'
        UI.statut = 'any'
        UI.mtier = 'all'
        UI.tri = 'name'
        UI.score = 'any'
        UI.caps = {}
        kbmNotify()
      }
      const uiFiltre = () => {
        if (UI.q.trim() !== '' || UI.prov !== 'all' || UI.type !== 'all' || UI.mtier !== 'all' || UI.statut !== 'any' || UI.score !== 'any') return true
        for (const k of Object.keys(UI.caps)) if (UI.caps[k] === true) return true
        return false
      }
      /** The mock-up's sort: on the DISPLAYED value, pending sheet
       *  included — not on a `val` that ignored unconfirmed values. */
      const uiNombre = (mo, k) => {
        const brut = String(kbmVal(mo, k) === null || kbmVal(mo, k) === undefined ? '' : kbmVal(mo, k)).replace(/[^0-9.]/g, '')
        const n = Number(brut)
        return brut !== '' && isFinite(n) ? n : -1
      }
      const uiRows = () => {
        const cherche = UI.q.trim().toLowerCase()
        const caps = CAPS.filter((c) => UI.caps[c.k] === true)
        const down = UI.statut === 'down' ? kbHealthDown(kbHealthGet()) : null
        // The models that do not answer are folded away until asked for: a list of 126 where 74 fail first shows the 52 that work.
        // A provider picked by name (its card, or the filter) is asked about as a whole: its models are all there, each with its reason on the row.
        const hidden = UI.statut !== 'down' && UI.showDown !== true && UI.prov === 'all' ? kbHealthDown(kbHealthGet()) : null
        const rows = KBM.models.filter((mo) => {
          if (hidden !== null && hidden[mo.route + '/' + mo.id] === true) return false
          if (UI.prov !== 'all' && kbProvOf(mo.route) !== UI.prov) return false
          if (UI.type !== 'all' && String(kbmVal(mo, 'type')) !== UI.type) return false
          if (UI.mtier !== 'all' && kbModelTier(mo) !== UI.mtier) return false
          if (UI.statut === 'ov' && kbmCountOv(mo) === 0) return false
          if (UI.statut === 'sync' && mo.synced !== true) return false
          if (UI.statut === 'pending' && mo.synced === true) return false
          if (UI.score !== 'any' && !(typeof KBM.scoreOf[mo.route + '/' + mo.id] === 'number' && KBM.scoreOf[mo.route + '/' + mo.id] >= Number(UI.score))) return false
          if (down !== null && down[mo.route + '/' + mo.id] !== true) return false
          for (const c of caps) if (kbmVal(mo, c.k) !== true) return false
          if (cherche !== '') {
            const foin = (mo.id + ' ' + mo.name + ' ' + mo.route + ' ' + String(kbmVal(mo, 'type'))).toLowerCase()
            if (foin.indexOf(cherche) < 0) return false
          }
          return true
        })
        if (UI.tri === 'context') return rows.sort((a, b) => uiNombre(b, 'context') - uiNombre(a, 'context'))
        if (UI.tri === 'score') return rows.sort((a, b) => kbScoreRank(KBM.scoreOf[b.route + '/' + b.id]) - kbScoreRank(KBM.scoreOf[a.route + '/' + a.id]) || String(a.name || a.id).localeCompare(String(b.name || b.id)))
        if (UI.tri === 'provider') return rows.sort((a, b) => (a.route + ' ' + a.id).localeCompare(b.route + ' ' + b.id))
        return rows.sort((a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id)))
      }
      // KB-SCORE-PURE-BEGIN
      /** A sort key: the score, and a model without one after every model that has one. Pure. */
      const kbScoreRank = (n) => (typeof n === 'number' && Number.isFinite(n) ? n : -1)
      /** The « Score ≥ » steps of the filter, only up to what the list reaches (no « 60+ » when nothing scores above 45). Pure. */
      const kbScoreSteps = (scores) => {
        const top = Math.max(0, ...Object.keys(scores || {}).map((k) => Number(scores[k])).filter((n) => Number.isFinite(n)))
        return [10, 20, 30, 40, 50, 60, 70].filter((n) => n <= top)
      }
      // KB-SCORE-PURE-END
      // KB-SYNCBG-PURE-BEGIN
      // models.dev is read in the background, by the page, once the Models tab is up. It reads the host's own cached index
      // (one request per model, no write) and never the two score sites: those stay a visible button.
      const KB_SYNC_PARALLEL = 4
      const KB_SYNC_RETRY_MS = 10 * 60 * 1000
      /** The models a background pass reads: not read yet, not being read, not a creation model, with a route and an id. Pure. */
      const kbSyncTodo = (models) => (Array.isArray(models) ? models : []).filter((mo) => mo.synced !== true && mo.loading !== true && mo.kind !== 'creation' && mo.route !== '' && mo.id !== '')
      /** Whether a pass starts now: something is left to read, none is running, and the last failure is old enough. `st` = { running, failedAt }. Pure. */
      const kbSyncDue = (st, todoCount, now) => st.running !== true && todoCount > 0 && (typeof st.failedAt !== 'number' || now - st.failedAt >= KB_SYNC_RETRY_MS)
      /** The age of the last read, as a text key and a number: « now », « 4 min », « 3 h ». Pure. */
      const kbSyncAge = (at, now) => {
        const min = Math.floor(Math.max(0, now - at) / 60000)
        return min < 1 ? { key: 'now', n: 0 } : (min < 60 ? { key: 'min', n: min } : { key: 'h', n: Math.floor(min / 60) })
      }
      // KB-SYNCBG-PURE-END
      const uiCaps =(mo) => CAPS.filter((c) => kbmVal(mo, c.k) === true)
      /** The tooltip of a capability icon: the label THEN the link —
       *  an icon alone says neither what it names, nor whether the datum is
       *  applied to the harness or annotated (the panel's public contract). */
      const kbmCapTip = (c) => m(c.t) + ' — ' + (c.wire === undefined ? m('kb.models.mark.note') : m('kb.models.mark.wire'))
      const uiTypeDef = (mo) => TYPES.filter((t) => t.id === String(kbmVal(mo, 'type')))[0] || null
      const uiSync = (mo) => {
        if (mo.loading === true) return { txt: m('kb.models.col.fetching'), cls: 'wait' }
        if (mo.synced === true) return { txt: m('kb.models.col.synced'), cls: 'ok' }
        if (Object.keys(mo.remote).length > 0) return { txt: m('kb.models.col.pending'), cls: 'wait' }
        return { txt: m('kb.models.col.nosync'), cls: 'no' }
      }
      // The sheet's values are shown even when unconfirmed: and it SAYS so.
      const uiAvis = (mo) => (mo.synced !== true && mo.loading !== true && Object.keys(mo.remote).length > 0
        ? m('kb.models.col.previewed', { n: Object.keys(mo.remote).length })
        : null)
      const uiPrix = (mo) => {
        // A creation model costs per unit (an image, a second, a thousand characters), not per million tokens.
        if (mo.kind === 'creation') {
          const p = String(mo.baseCtl.unitPrice === undefined ? '' : mo.baseCtl.unitPrice)
          const u = String(mo.baseCtl.unit === undefined ? '' : mo.baseCtl.unit)
          return p === '' ? null : '$' + p + (u === '' ? '' : ' / ' + m('kb.models.unit.' + u))
        }
        const a = String(kbmVal(mo, 'costIn') === null || kbmVal(mo, 'costIn') === undefined ? '' : kbmVal(mo, 'costIn'))
        const b = String(kbmVal(mo, 'costOut') === null || kbmVal(mo, 'costOut') === undefined ? '' : kbmVal(mo, 'costOut'))
        if (a === '' && b === '') return null
        return '$' + (a === '' ? '—' : a) + ' / $' + (b === '' ? '—' : b)
      }
      // The status options carry the page's own marks: the blue dot of models.dev and the amber dot of an override.
      const OPT_STATUT = () => [
        { v: 'any', t: m('kb.models.anystatus'), c: m('kb.models.opt.anystatus'), i: Ic('filter', 14) },
        { v: 'ov', t: m('kb.models.statut.ov'), i: h('span', { className: 'kbmp-dot ov' }) },
        { v: 'sync', t: m('kb.models.statut.sync'), i: h('span', { className: 'kbmp-dot sync' }) },
        { v: 'pending', t: m('kb.models.statut.pending'), i: Ic('clock', 14) },
        // Offered while the health chip has something to say (and while it is the active choice, so the menu never shows a value it lacks).
      ].concat(kbHealthGet() !== null || UI.statut === 'down' ? [{ v: 'down', t: m('kb.models.statut.down'), i: Ic('alert', 14) }] : [])
      const OPT_TRI = () => [
        { v: 'name', t: m('kb.models.tri.name'), i: Ic('az', 14) },
        { v: 'context', t: m('kb.models.tri.context'), i: Ic('layers', 14) },
        { v: 'provider', t: m('kb.models.tri.provider'), i: Ic('cube', 14) },
      ].concat(Object.keys(KBM.scoreOf).length > 0 ? [{ v: 'score', t: m('kb.models.tri.score'), i: Ic('bars', 14) }] : [])

      const Loupe = () => h('svg', { className: 'kbmp-loupe', viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' },
        h('circle', { cx: 7, cy: 7, r: 4.6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4 }),
        h('path', { d: 'M10.6 10.6 14 14', fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }))

      /** DSH's `Menu`: a trigger + a list, closed on a click outside.
       *
       *  `props.field` — and NEVER `props.key`: React reserves `key` for
       *  reconciliation and does not pass it to the component. The four filters
       *  therefore read `UI[undefined]`, displayed « Provider · undefined » and
       *  applied nothing (the selection was written to `UI.undefined`). */
      const Menu = (props) => {
        const ouvert = UI.menu === props.id
        const multi = props.multi === true
        const listRef = React.useRef(null)
        // The first option under the keyboard when the menu opens: the chosen one, else the first.
        React.useEffect(() => {
          if (ouvert !== true || listRef.current === null) return
          const f = listRef.current.querySelector('[aria-selected="true"]') || listRef.current.querySelector('button')
          if (f !== null) f.focus({ preventScroll: true })
        }, [ouvert])
        const picked = multi ? props.options.filter((o) => props.values.indexOf(o.v) >= 0) : []
        const choix = multi ? (picked.length === 1 ? picked[0] : undefined) : props.options.filter((o) => o.v === UI[props.field])[0]
        const actif = multi ? picked.length > 0 : (choix !== undefined && choix.v !== props.defaut)
        const dit = multi
          ? (picked.length === 0 ? m('kb.models.opt.allcaps') : (picked.length === 1 ? picked[0].t : m('kb.models.cap.n', { n: picked.length })))
          : (choix === undefined ? props.label : (choix.c !== undefined ? choix.c : choix.t))
        // A filter at rest shows its own icon; once a value is chosen the button shows that value's icon (the provider's logo, the type's glyph).
        const own = actif === true && choix !== undefined && choix.i !== undefined
        const isSel = (o) => (multi ? props.values.indexOf(o.v) >= 0 : o.v === UI[props.field])
        const pick = (ev, o) => {
          ev.stopPropagation()
          if (multi && o.v !== 'all') { props.onToggle(o.v); return }
          if (multi) { props.onAll(); UI.menu = null; kbmNotify(); return }
          UI[props.field] = o.v; UI.page = 1; UI.menu = null; kbmNotify()
        }
        return h('div', { className: 'kbm-menu-root kbmp-menu' },
          h('button', {
            type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline kbmp-trig' + (actif === true ? ' on' : ''),
            'data-kbm': 'menu-' + props.id, 'aria-haspopup': 'listbox', 'aria-expanded': ouvert,
            'aria-label': props.label + ' — ' + dit, title: props.label + ' — ' + dit,
            onClick: (ev) => { ev.stopPropagation(); uiSet('menu', ouvert === true ? null : props.id) },
          },
          h('span', { className: 'kbmp-trigi' + (own === true ? '' : ' gen') }, own === true ? choix.i : props.icon),
          h('span', { className: 'kbmp-triglab' }, props.label + ' · '),
          h('span', { className: 'kbmp-trigval' }, dit),
          h('span', { className: 'kbmp-trigchev' }, Ic('chevron', 13))),
          ouvert === true
            ? h('div', {
              className: 'kbm-menu-list kbmp-pop', role: 'listbox', 'aria-multiselectable': multi ? 'true' : undefined, ref: listRef,
              onKeyDown: (ev) => {
                if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return
                const items = Array.from(ev.currentTarget.querySelectorAll('button'))
                if (items.length === 0) return
                ev.preventDefault()
                const at = items.indexOf(document.activeElement)
                items[(at + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus()
              },
            },
            props.options.map((o) => h('button', {
              type: 'button', role: 'option', key: o.v, 'aria-selected': isSel(o) === true || (multi && o.v === 'all' && picked.length === 0),
              className: 'kbm-menu-item' + (isSel(o) === true || (multi && o.v === 'all' && picked.length === 0) ? ' kbm-menu-selected' : ''),
              'data-kbm': 'opt-' + props.id + '-' + o.v,
              onClick: (ev) => pick(ev, o),
            },
            h('span', { className: 'kbmp-opti' }, o.i === undefined ? null : o.i),
            h('span', { className: 'kbm-menu-itemLabel' }, o.t),
            isSel(o) === true || (multi && o.v === 'all' && picked.length === 0) ? h('span', { className: 'kbmp-optck' }, Ic('check', 14)) : null)))
            : null)
      }

      // One skeleton helper for every list of the GUI, published by the core plugin (window.__KB_SKEL__: bones in the
      // boxes of the real rows, a soft shimmer, nothing under reduced motion). Without it the old line of text shows.
      const skelOf = () => {
        try {
          const k = window.__KB_SKEL__
          return (k !== null && k !== undefined && typeof k.bone === 'function' && typeof k.wrap === 'function') ? k : null
        } catch (e) { return null }
      }

      /** A line of the dense list — and, when it is open, the mock-up's
       *  editor in a dialog. The dialog lives INSIDE the line (fixed position):
       *  the line's hooks stay valid as they are. */
      const Row = (props) => {
        const mo = props.mo
        const ouvert = mo.open === true
        const caps = uiCaps(mo)
        const type = uiTypeDef(mo)
        const sy = uiSync(mo)
        const avis = uiAvis(mo)
        const nOv = kbmCountOv(mo)
        const kept = Object.keys(mo.ov).filter((k) => mo.remote[k] !== undefined).length
        const draft = useDraft(mo.name, (v) => kbmRename(mo, v))
        const visibles = caps.slice(0, 4)
        const reste = caps.length - visibles.length
        const prix = uiPrix(mo)
        const ctx = String(kbmVal(mo, 'context') === null || kbmVal(mo, 'context') === undefined ? '' : kbmVal(mo, 'context'))
        const colonnes = []
        const label = mo.route === '' ? '—' : (KBM.live === true ? pvLabel(kbProvOf(mo.route)) : mo.route)
        const custom = mo.route !== '' && kbProvOf(mo.route) !== mo.route
        const mx = kbMxSlots(caps.map((c) => c.k))
        const capIcon = (c, size) => h(Tip, { key: c.k, text: kbmCapTip(c) }, h('span', { className: 'kbmp-capi', style: { color: c.tint } }, Ic(c.icon, size)))
        // ── MODEL : name, then "id · type · price". Narrow containers also show the provider and the capability
        //    icons on that line (the dedicated columns appear from 860 px).
        colonnes.push(h('div', { className: 'kbmp-c kbmp-cmodel', key: 'm' },
          h('div', { className: 'kbmp-nameline' },
            h('input', Object.assign({
              className: 'kbm-in-input kbmp-nom', 'aria-label': m('kb.models.name'), 'data-kbm': 'model-name',
              title: mo.name || mo.id, readOnly: mo.kind === 'creation',
            }, draft))),
          h('div', { className: 'kbmp-metaline' },
            h('input', {
              className: 'kbm-in-input kbmp-id', value: mo.id, 'aria-label': m('kb.models.id'),
              'data-kbm': 'model-id', readOnly: KBM.live === true && mo.route !== '',
              title: mo.id, onChange: (ev) => { mo.id = ev.target.value; kbmNotify() },
            }),
            type === null ? null : h('span', { className: 'kbmp-msep kbmp-sep2', key: 'st' }, '·'),
            type === null ? null : h('span', { className: 'kbmp-mtype', key: 'ty' }, h('span', { className: 'kbmp-tyi', style: { color: type.tint } }, Ic(type.icon, 12)), m(type.t)),
            prix === null ? null : h('span', { className: 'kbmp-msep kbmp-sep2', key: 'sp' }, '·'),
            prix === null ? null : h('span', { className: 'kbmp-mprix', key: 'pr', title: m('kb.models.col.price') }, prix),
            typeof KBM.scoreOf[mo.route + '/' + mo.id] === 'number' ? h('span', { className: 'kbmp-score', key: 'sc', 'data-kbm': 'row-score', title: m('kb.models.score.badge', { n: KBM.scoreOf[mo.route + '/' + mo.id] }) }, 'II ' + String(KBM.scoreOf[mo.route + '/' + mo.id])) : null,
            props.down !== undefined ? h('span', { className: 'kbmp-why', 'data-kbm': 'row-why', title: props.down.code }, m('kb.health.rowwhy', { why: m(kbHealthWhy(props.down, kbHealthFree(props.down.route, mo.id, Object.keys(FREE_LINKS)))) })) : null,
            h('span', { className: 'kbmp-nar', key: 'nar' },
              KBM.live === true ? h('span', { className: 'kbmp-msep' }, '·') : null,
              KBM.live === true ? h('span', { className: 'kbmp-mcellroute' }, mo.route === '' ? null : h(LogoProv, { route: kbProvOf(mo.route), taille: 14 }), h('span', { className: 'kbmp-mroute', title: m('kb.models.route') + ' ' + mo.route }, label)) : null,
              caps.length === 0 ? null : h('span', { className: 'kbmp-caprow' }, visibles.map((c) => capIcon(c, 16)), reste > 0 ? h('span', { className: 'kbmp-plus' }, m('kb.models.more', { n: reste })) : null)))))
        // ── PROVIDER: its icon and its whole name (no more "ant…").
        colonnes.push(h('div', { className: 'kbmp-c kbmp-cprov', key: 'p' },
          mo.route === '' ? h('span', { className: 'kbmp-dim' }, '—')
            : [h(LogoProv, { route: kbProvOf(mo.route), taille: 16, key: 'l' }), h('span', { className: 'kbmp-provname', key: 'n', 'data-kbm': 'row-route', title: m('kb.models.route') + ' ' + mo.route }, label), custom ? h('span', { className: 'kbpv-tag', key: 't', 'data-kbm': 'row-custom' }, m('kb.models.custom.tag')) : null]))
        // ── CAPABILITIES: the compact list (narrow) and the fixed-slot matrix (wide); CSS shows one.
        colonnes.push(h('div', { className: 'kbmp-c kbmp-ccaps', key: 'c' },
          caps.length === 0
            ? h('span', { className: 'kbmp-dim kbmp-capsl' }, '—')
            : h('span', { className: 'kbmp-caprow kbmp-capsl' },
              caps.slice(0, 4).map((c) => capIcon(c, 16)),
              (caps.length - 4 > 0 || (caps.length === 2 && caps[0].k === 'textIn' && caps[1].k === 'textOut'))
                ? h('span', { className: 'kbmp-txtonly' }, m('kb.models.textonly'))
                : null,
              caps.length - 4 > 0 ? h('span', { className: 'kbmp-plus' }, m('kb.models.more', { n: caps.length - 4 })) : null),
          h('span', { className: 'kbmp-mx', 'data-kbm': 'row-matrix' },
            KB_MATRIX.map((k, i) => h('span', { className: 'kbmp-mxc', key: k }, mx.slots[i] === true ? capIcon(CAPS.filter((c) => c.k === k)[0], 15) : h('span', { className: 'kbmp-mxoff', 'aria-hidden': 'true' }))),
            h('span', { className: 'kbmp-mxc', key: 'x' }, mx.extras.length === 0 ? null
              : h(Tip, { text: mx.extras.map((k) => m(CAPS.filter((c) => c.k === k)[0].t)).join(' · ') }, h('span', { className: 'kbmp-plus' }, '+' + String(mx.extras.length)))))))
        colonnes.push(h('div', { className: 'kbmp-c kbmp-cctx', key: 'x' },
          ctx === '' ? h('span', { className: 'kbmp-dim' }, '—') : h('span', { title: kbCapExact(ctx) !== '' ? kbCapExact(ctx) : undefined }, pretty(ctx) === '' ? ctx : pretty(ctx))))
        // ── SOURCE: where the values come from, then how many are yours (amber text, only when there are some:
        //    a pill on every row said nothing).
        colonnes.push(h('div', { className: 'kbmp-c kbmp-csrc', key: 's' },
          h('span', { className: 'kbmp-sy ' + sy.cls, title: sy.txt }, h('span', { className: 'kbmp-point' }), sy.txt),
          avis === null ? null : h('span', { className: 'kbmp-avis', title: avis }, avis),
          nOv > 0
            ? h(Tip, { text: m(nOv > 1 ? 'kb.models.ovline' : 'kb.models.ovline1', { n: nOv, m: kept }) + ' — ' + m('kb.models.ovtip', { n: nOv, m: kept }) },
              h('span', { className: 'kbmp-ovline', 'data-kbm': 'ovpill' }, m(nOv > 1 ? 'kb.models.ovpill' : 'kb.models.ovpill1', { n: nOv })))
            : null))
        colonnes.push(h('div', { className: 'kbmp-c kbmp-cact', key: 'a' },
          h('button', {
            type: 'button', className: 'kbm-btn kbm-btn-icon kbm-btn-ghost', 'data-kbm': 'expand',
            'aria-expanded': ouvert, 'aria-label': (ouvert === true ? m('kb.models.hide') : m('kb.models.show')) + ' ' + mo.id,
            onClick: () => kbmOpen(mo.key),
          }, h('span', { className: 'kbmp-chev' + (ouvert === true ? ' open' : '') }, Ic('chevron', 16))),
          // A creation model belongs to the server: there is nothing to erase here.
          mo.kind === 'creation' ? null : h('button', {
            type: 'button', className: 'kbm-btn kbm-btn-icon kbm-btn-ghost kbmp-danger', 'data-kbm': 'remove',
            'aria-label': (KBM.live === true && mo.kind !== 'local' ? m('kb.models.remove.annotations') : m('kb.models.delete')) + ' ' + (mo.id || mo.name || ''),
            onClick: () => kbmRemove(mo.key),
          }, Ic('trash', 16))))
        return h('div', {
          className: 'kbm-item kbmp-lig' + (ouvert === true ? ' open' : '') + (props.compact === true ? ' compact' : ''),
          'data-kbm': 'item', 'data-kbm-key': mo.route + '/' + mo.id, 'data-kbm-kind': mo.kind,
        },
        // A click anywhere on the row opens its sheet on the right, like its arrow (its name and id included: they are edited in the sheet);
        // a click on a button, a link or a switch inside the row stays that control's.
        h('div', { className: 'kbmp-cols', 'data-kbm': 'row-open', onClick: (ev) => { const t = ev.target; if (t && typeof t.closest === 'function' && t.closest('button,a,select,[role="switch"],[role="menu"]') !== null) return; if (t.closest('input,textarea') !== null && t.closest('.kbmp-cmodel') === null) return; if (ouvert !== true) kbmOpen(mo.key) } }, colonnes),
        KBM.live === true && mo.kind === 'local' ? h('div', { className: 'kbmp-note', 'data-kbm': 'row-local' }, m('kb.models.local')) : null,
        // While the sheet is open its mask covers the row: the message is drawn inside the sheet then (A3-10).
        ouvert !== true && mo.error !== null && mo.error !== undefined ? h('div', { className: 'kbmp-err', 'data-kbm': 'row-error', role: 'status' }, String(mo.error)) : null,
        ouvert === true
          ? h('div', {
            className: 'kbm-mdl-root kbmp-side', 'data-kbm': 'modal',
            onMouseDown: (ev) => { if (ev.target === ev.currentTarget) kbmOpen(mo.key) },
          },
          h('div', { className: 'kbm-mdl-mask' }),
          h('div', {
            className: 'kbm-mdl-dialog kbmp-mdl', role: 'dialog', 'aria-modal': 'true',
            'aria-label': m('kb.models.details') + ' — ' + mo.id,
          },
          h('div', { className: 'kbm-mdl-header' },
            h('div', { className: 'kbmp-mdlhead' },
              h('div', { className: 'kbm-mdl-title' }, mo.name || mo.id),
              h('div', { className: 'kbmp-mdlsub' }, (KBM.live === true && mo.route !== '' ? mo.route + ' · ' : '') + mo.id
                + (mo.kind === 'local' ? ' · ' + m('kb.models.prov.local') : ''))),
            h('button', {
              type: 'button', className: 'kbm-mdl-close', 'data-kbm': 'close',
              'aria-label': m('kb.models.hide') + ' ' + mo.id, onClick: () => kbmOpen(mo.key),
            }, h('span', { className: 'kbmp-x' }, '×'))),
          h('div', { className: 'kbm-mdl-body kbmp-mdlbody' },
            mo.error !== null && mo.error !== undefined && kbmFieldOwned(mo) !== true ? h('div', { className: 'kbmp-err kbmp-err-mdl', 'data-kbm': 'modal-error', role: 'alert' }, String(mo.error)) : null,
            mo.kind === 'creation' ? h('div', { className: 'kbmp-note', 'data-kbm': 'modal-creation' }, m('kb.models.creation')) : null,
            // The display name, edited here now that a click on the row opens this sheet (it was the row's own field).
            h('label', { className: 'kbmp-mdlname' }, h('span', null, m('kb.models.name')),
              h('input', Object.assign({ className: 'kbm-in-input', 'data-kbm': 'modal-name', readOnly: mo.kind === 'creation' }, draft))),
            h(Details, { mo: mo }))))
          : null)
      }

      /** The catalogue list is long: it is cut into pages (10 lines),
       *  and the footer always says where we are in the filtered total. */
      const ROWS_PAR_PAGE = 10
      /** The catalogue list: dense, its filters, its counter. The old
       *  « Providers » tab is melted in: the native rows below
       *  already manage the providers (key, route, deletion) — a duplicate
       *  of the same list said nothing more. The API key and the base
       *  URL stay OUTSIDE the panel (the warning says so at the top). */
      // « Providers » tab: DSH's native section stays EMPTY under our
      // panel — DSH's Edit/Delete rows live in the native
      // « Models » page, not in this section — so the tab showed nothing
      // at all while announcing « Providers 9 » (finding of the visual
      // campaign). Here we list what the host really exposes: the route and the
      // number of models it carries. Nothing is invented.
      // ── provider logos: Simple Icons CDN, initial-chip fallback ──────
      // A missing logo (offline, unknown route) breaks nothing: the chip
      // takes the first letter of the route. Mapping by substring, because
      // real routes carry suffixes (qwen-token-plan, vercel-ai-
      // gateway, xiaomi-token-plan-ams…).
      const LOGO_SLUGS = [
        ['openrouter', 'openrouter'], ['anthropic', 'anthropic'], ['deepseek', 'deepseek'],
        ['google', 'google'], ['gemini', 'googlegemini'], ['openai', 'openai'],
        ['qwen', 'qwen'], ['vercel', 'vercel'], ['ollama', 'ollama'], ['xiaomi', 'xiaomi'],
        ['mistral', 'mistralai'], ['groq', 'groq'], ['perplexity', 'perplexity'],
        ['huggingface', 'huggingface'], ['together', 'togetherai'], ['xai', 'xai'],
      ]
      const logoSlugDe = (route) => {
        const r = String(route || '').toLowerCase()
        const found = LOGO_SLUGS.find((p) => r.indexOf(p[0]) >= 0)
        return found === undefined ? null : found[1]
      }
      // KB-LOGO-PURE-BEGIN
      // A provider logo comes from this bundle (logos/, served by /kybernos-models/logo), never from a third-party CDN: a page that shows
      // twenty logos must not tell a CDN which providers a person looks at (it used to ask an icon CDN). The slugs above are
      // simple-icons names; each maps to the models.dev logo the bundle ships, and a provider without one shows its initial.
      const LOGO_ALIAS = { googlegemini: 'google', qwen: 'alibaba', ollama: 'ollama-cloud', mistralai: 'mistral', together: 'togetherai', ovh: 'ovhcloud', alibabacloud: 'alibaba' }
      const kbLogoLocalId = (slug, catalogue) => {
        const s = String(slug === null || slug === undefined ? '' : slug)
        const id = Object.prototype.hasOwnProperty.call(LOGO_ALIAS, s) ? LOGO_ALIAS[s] : s
        const list = Array.isArray(catalogue) ? catalogue : []
        const found = list.find((p) => p !== null && typeof p === 'object' && p.id === id && p.logo === true)
        return found === undefined ? null : found.id
      }
      // KB-LOGO-PURE-END
      // ── provider catalogue (source: https://models.dev/providers/) ──
      // Entries: { id, nom, env, url, logo, libre }. `libre` marks the providers that offer FREE models under a quota
      // (OpenRouter: openrouter.ai/collections/free-models; NVIDIA NIM preview: build.nvidia.com/models → nim_type_preview).
      // The `logo` slug is a simple-icons name, turned into the logo the bundle ships by kbLogoLocalId; none → the initial.
      // A prefill writes nothing by itself: it proposes slug, baseURL and env variable name, and the person confirms with « Add ».
      // Vercel Token Pass is a plan of Vercel AI Gateway (same endpoint and keys): only these nine featured models
      // belong to it, while the gateway's model listing carries hundreds of others.
      const TOKEN_PASS_MODELS = [
        { id: 'moonshotai/kimi-k3', name: 'Kimi K3', contextWindow: 1000000, maxTokens: 131072, input: ['text', 'image'] },
        { id: 'moonshotai/kimi-k3.1-pro', name: 'Kimi K3.1 Pro', contextWindow: 1000000, maxTokens: 262144, input: ['text', 'image'] },
        { id: 'zai/glm-5.3', name: 'GLM 5.3', contextWindow: 1000000, maxTokens: 131072, input: ['text'] },
        { id: 'zai/glm-5.3-flash', name: 'GLM 5.3 Flash', contextWindow: 1000000, maxTokens: 131000, input: ['text', 'image'] },
        { id: 'zai/glm-5.4', name: 'GLM 5.4', contextWindow: 1048576, maxTokens: 262144, input: ['text', 'image'] },
        { id: 'deepseek/deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash', contextWindow: 1048576, maxTokens: 32768, input: ['text', 'image'] },
        { id: 'deepseek/deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash 1017', contextWindow: 1048576, maxTokens: 262144, input: ['text', 'image'] },
        { id: 'deepseek/deepseek-v4.1-flash-1214', name: 'DeepSeek V4.1 Flash 1214', contextWindow: 1048576, maxTokens: 262144, input: ['text', 'image'] },
        { id: 'amazon/ergo-1.0', name: 'Ergo 1.0', contextWindow: 1048576, maxTokens: 131072, input: ['text'] },
      ]
      const TOKEN_PASS = 'vercel-token-pass'
      const PROV_CATALOG = [
        { id: 'openrouter', nom: 'OpenRouter', env: 'OPENROUTER_API_KEY', url: 'https://openrouter.ai/api/v1', logo: 'openrouter', libre: true },
        { id: 'nvidia', nom: 'NVIDIA NIM', env: 'NVIDIA_API_KEY', url: 'https://integrate.api.nvidia.com/v1', logo: 'nvidia', libre: true },
        { id: 'groq', nom: 'Groq', env: 'GROQ_API_KEY', url: 'https://api.groq.com/openai/v1', logo: 'groq' },
        { id: 'cerebras', nom: 'Cerebras', env: 'CEREBRAS_API_KEY', url: 'https://api.cerebras.ai/v1', logo: 'cerebras' },
        { id: 'mistral', nom: 'Mistral', env: 'MISTRAL_API_KEY', url: 'https://api.mistral.ai/v1', logo: 'mistralai' },
        { id: 'cohere', nom: 'Cohere', env: 'COHERE_API_KEY', url: 'https://api.cohere.ai/compatibility/v1', logo: 'cohere' },
        { id: 'xai', nom: 'xAI', env: 'XAI_API_KEY', url: 'https://api.x.ai/v1', logo: 'xai' },
        { id: 'perplexity', nom: 'Perplexity', env: 'PERPLEXITY_API_KEY', url: 'https://api.perplexity.ai', logo: 'perplexity' },
        { id: 'togetherai', nom: 'Together AI', env: 'TOGETHER_API_KEY', url: 'https://api.together.xyz/v1', logo: 'togetherai' },
        { id: 'fireworks-ai', nom: 'Fireworks AI', env: 'FIREWORKS_API_KEY', url: 'https://api.fireworks.ai/inference/v1', logo: null },
        { id: 'deepinfra', nom: 'Deep Infra', env: 'DEEPINFRA_API_KEY', url: 'https://api.deepinfra.com/v1/openai', logo: null },
        { id: 'novita-ai', nom: 'Novita AI', env: 'NOVITA_API_KEY', url: 'https://api.novita.ai/openai', logo: null },
        { id: 'siliconflow', nom: 'SiliconFlow', env: 'SILICONFLOW_API_KEY', url: 'https://api.siliconflow.com/v1', logo: null },
        { id: 'huggingface', nom: 'Hugging Face', env: 'HF_TOKEN', url: 'https://router.huggingface.co/v1', logo: 'huggingface' },
        { id: 'chutes', nom: 'Chutes', env: 'CHUTES_API_KEY', url: 'https://llm.chutes.ai/v1', logo: null },
        { id: 'nano-gpt', nom: 'NanoGPT', env: 'NANO_GPT_API_KEY', url: 'https://nano-gpt.com/api/v1', logo: null },
        { id: 'zai', nom: 'Z.AI', env: 'ZHIPU_API_KEY', url: 'https://api.z.ai/api/paas/v4', logo: null },
        { id: 'zhipuai', nom: 'Zhipu AI', env: 'ZHIPU_API_KEY', url: 'https://open.bigmodel.cn/api/paas/v4', logo: null },
        { id: 'moonshotai', nom: 'Moonshot AI', env: 'MOONSHOT_API_KEY', url: 'https://api.moonshot.ai/v1', logo: null },
        { id: 'minimax', nom: 'MiniMax', env: 'MINIMAX_API_KEY', url: 'https://api.minimax.io/v1', logo: null },
        { id: 'alibaba', nom: 'Alibaba (DashScope)', env: 'DASHSCOPE_API_KEY', url: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', logo: 'alibabacloud' },
        { id: 'stepfun-ai', nom: 'StepFun', env: 'STEPFUN_API_KEY', url: 'https://api.stepfun.ai/v1', logo: null },
        { id: 'baseten', nom: 'Baseten', env: 'BASETEN_API_KEY', url: 'https://inference.baseten.co/v1', logo: null },
        { id: 'nebius', nom: 'Nebius', env: 'NEBIUS_API_KEY', url: 'https://api.tokenfactory.nebius.com/v1', logo: null },
        { id: 'ovhcloud', nom: 'OVHcloud AI', env: 'OVHCLOUD_API_KEY', url: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', logo: 'ovh' },
        { id: 'scaleway', nom: 'Scaleway', env: 'SCALEWAY_API_KEY', url: 'https://api.scaleway.ai/v1', logo: 'scaleway' },
        { id: 'crusoe', nom: 'Crusoe', env: 'CRUSOE_API_KEY', url: 'https://api.inference.crusoecloud.com/v1', logo: null },
        { id: 'vultr', nom: 'Vultr', env: 'VULTR_API_KEY', url: 'https://api.vultrinference.com/v1', logo: 'vultr' },
        { id: 'digitalocean', nom: 'DigitalOcean', env: 'DIGITALOCEAN_ACCESS_TOKEN', url: 'https://inference.do-ai.run/v1', logo: 'digitalocean' },
        { id: 'hetzner', nom: 'Hetzner', env: 'HETZNER_API_KEY', url: 'https://inference.hetzner.com/api/v1', logo: 'hetzner' },
        { id: 'vercel', nom: 'Vercel AI Gateway', env: 'AI_GATEWAY_API_KEY', url: 'https://ai-gateway.vercel.sh/v1', logo: 'vercel' },
        { id: TOKEN_PASS, nom: 'Vercel Token Pass', env: 'AI_GATEWAY_API_KEY', url: 'https://ai-gateway.vercel.sh/v1', logo: 'vercel', models: TOKEN_PASS_MODELS },
        { id: 'requesty', nom: 'Requesty', env: 'REQUESTY_API_KEY', url: 'https://router.requesty.ai/v1', logo: null },
        { id: 'aihubmix', nom: 'AIHubMix', env: 'AIHUBMIX_API_KEY', url: 'https://aihubmix.com/v1', logo: null },
        { id: '302ai', nom: '302.AI', env: '302AI_API_KEY', url: 'https://api.302.ai/v1', logo: null },
        { id: 'poe', nom: 'Poe', env: 'POE_API_KEY', url: 'https://api.poe.com/v1', logo: null },
        { id: 'venice', nom: 'Venice AI', env: 'VENICE_API_KEY', url: 'https://api.venice.ai/api/v1', logo: null },
        { id: 'upstage', nom: 'Upstage', env: 'UPSTAGE_API_KEY', url: 'https://api.upstage.ai/v1/solar', logo: null },
        { id: 'sarvam', nom: 'Sarvam AI', env: 'SARVAM_API_KEY', url: 'https://api.sarvam.ai/v1', logo: null },
        { id: 'ai21', nom: 'AI21 Labs', env: 'AI21_API_KEY', url: 'https://api.ai21.com/studio/v1', logo: null },
        { id: 'modelscope', nom: 'ModelScope', env: 'MODELSCOPE_API_KEY', url: 'https://api-inference.modelscope.cn/v1', logo: null },
        { id: 'ollama-cloud', nom: 'Ollama Cloud', env: 'OLLAMA_API_KEY', url: 'https://ollama.com/v1', logo: 'ollama' },
        { id: 'lmstudio', nom: 'LM Studio', env: 'LMSTUDIO_API_KEY', url: 'http://127.0.0.1:1234/v1', logo: null },
        { id: 'friendli', nom: 'FriendliAI', env: 'FRIENDLI_TOKEN', url: 'https://api.friendli.ai/serverless/v1', logo: null },
        { id: 'io-net', nom: 'IO.NET', env: 'IOINTELLIGENCE_API_KEY', url: 'https://api.intelligence.io.solutions/api/v1', logo: null },
        { id: 'kilo', nom: 'Kilo Gateway', env: 'KILO_API_KEY', url: 'https://api.kilo.ai/api/gateway', logo: null },
        { id: 'nearai', nom: 'NEAR AI Cloud', env: 'NEARAI_API_KEY', url: 'https://cloud-api.near.ai/v1', logo: null },
        { id: 'edenai', nom: 'Eden AI', env: 'EDENAI_API_KEY', url: 'https://api.edenai.run/v3', logo: null },
        { id: 'helicone', nom: 'Helicone', env: 'HELICONE_API_KEY', url: 'https://ai-gateway.helicone.ai/v1', logo: null },
      ]
      // « free models under quota » links — the two providers of the
      // request (02/10); a future `libre` entry of the catalogue will have its own.
      const FREE_LINKS = {
        openrouter: 'https://openrouter.ai/collections/free-models',
        nvidia: 'https://build.nvidia.com/models?filters=nimType%3Anim_type_preview',
      }
      // KB-FK-PURE-BEGIN
      // ── « Free with your own key »: the providers a beta tester can plug in with a free key of their own ──
      // Each one was read on its own pages (pricing, terms) on 2026-12-07, see docs/dev/free-llm-providers.md: a free tier that is
      // really free, an OpenAI-compatible endpoint, a first-party operator (no reseller of other vendors' models). Every key is the
      // tester's own: none of these terms lets one account serve other people, so nothing here goes through a Kybernos account.
      // `regle` says which listed models are free: 'flag' = what the listing marks free (`:free`, zero price: live-models.mjs freeOf),
      // 'all' = the free tier covers every model the key lists, a RegExp = the ids it matches. `cle` is where the key is made.
      // The words (quota, note) are the table's `kb.fk.<id>.quota` / `kb.fk.<id>.note`.
      const KB_FREE_KEYS = [
        { id: 'openrouter', nom: 'OpenRouter', env: 'OPENROUTER_API_KEY', url: 'https://openrouter.ai/api/v1', cle: 'https://openrouter.ai/settings/keys', regle: 'flag' },
        { id: 'groq', nom: 'Groq', env: 'GROQ_API_KEY', url: 'https://api.groq.com/openai/v1', cle: 'https://console.groq.com/keys', regle: 'all' },
        { id: 'kilo', nom: 'Kilo Gateway', env: 'KILO_API_KEY', url: 'https://api.kilo.ai/api/gateway', cle: 'https://app.kilo.ai', regle: 'flag' },
        { id: 'google', nom: 'Google AI Studio', env: 'GOOGLE_API_KEY', url: 'https://generativelanguage.googleapis.com/v1beta/openai', cle: 'https://aistudio.google.com/apikey', regle: /^gemini-.*flash|^gemma-/i },
        { id: 'nvidia', nom: 'NVIDIA NIM', env: 'NVIDIA_API_KEY', url: 'https://integrate.api.nvidia.com/v1', cle: 'https://build.nvidia.com/settings/api-keys', regle: 'all' },
        { id: 'zai', nom: 'Z.ai (GLM)', env: 'ZHIPU_API_KEY', url: 'https://api.z.ai/api/paas/v4', cle: 'https://z.ai/manage-apikey/apikey-list', regle: /^glm-[0-9.]+v?-flash$/i },
        { id: 'requesty', nom: 'Requesty', env: 'REQUESTY_API_KEY', url: 'https://router.requesty.ai/v1', cle: 'https://app.requesty.ai/api-keys', regle: 'flag' },
        { id: 'cohere', nom: 'Cohere', env: 'COHERE_API_KEY', url: 'https://api.cohere.ai/compatibility/v1', cle: 'https://dashboard.cohere.com/api-keys', regle: 'all' },
        { id: 'sea-lion', nom: 'SEA-LION', env: 'SEA_LION_API_KEY', url: 'https://api.sea-lion.ai/v1', cle: 'https://playground.sea-lion.ai/', regle: 'all' },
      ]
      /** Where a provider sits under the All / Premium / Free / Local filter of the Providers tab. Pure.
       *  Local: it runs on this computer (an Ollama or LM Studio route, or an address on this machine); Free: one of the
       *  « free with your own key » providers above; Premium: every other one. */
      const kbPvTier = (route, prof) => {
        const r = String(route === undefined || route === null ? '' : route)
        const url = prof !== null && typeof prof === 'object' && typeof prof.baseURL === 'string' ? prof.baseURL : ''
        if (/^\w+:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(url)) return 'local'
        if (/^(ollama|lmstudio|lm-studio)(?!-cloud)/i.test(r)) return 'local'
        if (KB_FREE_KEYS.some((e) => e.id === r)) return 'free'
        return 'premium'
      }
      /** A model's place under All / Premium / Free / Local: its provider's, and Free for a model its provider marks free (« :free »). */
      const kbModelTier = (mo) => {
        const route = kbProvOf(mo.route)
        const t = kbPvTier(route, kbMOBJ(KBM.userProviders)[route])
        if (t === 'local') return 'local'
        return t === 'free' || /:free$/.test(String(mo.id)) ? 'free' : 'premium'
      }
      /** Listed models that are not chat models (speech, embeddings, safety classifiers, images): never added as free chat models. */
      const KB_FREE_NOT_CHAT = /whisper|tts|speech|transcri|embed|rerank|guard|moderation|orpheus|playai|image|ocr|native-audio|-live|aqa/i
      /** The free models of one listing under a provider's rule, in listing order, at most `max`. Pure. */
      const kbFreePick = (regle, models, max) => {
        const list = Array.isArray(models) ? models : []
        const ok = regle === 'all' ? () => true
          : (regle instanceof RegExp ? (c) => regle.test(String(c.id)) : (c) => c.free === true)
        // Google lists its ids as « models/<id> » and is called with the bare id.
        return list.filter((c) => c !== null && typeof c === 'object' && typeof c.id === 'string')
          .map((c) => (c.id.indexOf('models/') === 0 ? { ...c, id: c.id.slice(7) } : c))
          .filter((c) => !KB_FREE_NOT_CHAT.test(c.id) && ok(c)).slice(0, max === undefined ? 40 : max)
      }
      /** The rows to write: the route's own rows first (a model the person already had stays), then the free ones it lacks. Pure. */
      const kbFreeRows = (have, free) => {
        const rows = (Array.isArray(have) ? have : []).filter((r) => r !== null && typeof r === 'object' && String(r.id || '').trim() !== '')
        const seen = new Set(rows.map((r) => String(r.id).trim()))
        const out = rows.slice()
        for (const c of free) if (!seen.has(c.id)) { seen.add(c.id); out.push(c) }
        return out
      }
      /** The proof call's answer, for the free-key card: 'ok' (it answered), 'key' (401/403: the key is refused), 'busy' (429, quota),
       *  'fail' (no protocol answered), 'unknown' (anything else). Pure. */
      const kbFreeProof = (o) => {
        if (o === null || typeof o !== 'object') return 'unknown'
        if (o.ok === true) return 'ok'
        if (o.error === 'refused' && (o.status === 401 || o.status === 403)) return 'key'
        if (o.error === 'rate-limited') return 'busy'
        if (o.error === 'unknown-protocol') return 'fail'
        return 'unknown'
      }
      // KB-FK-PURE-END
      // The full models.dev catalogue (~210 providers), served by the host; until
      // it has arrived (or if the host is old), the short list
      // above stands. `libre` and the « free » links stay ours.
      let KB_CATALOGUE = PROV_CATALOG
      const chatRoute = 'openai-codex'
      const chatName = 'ChatGPT Subscription'
      const subscriptions = [
        { id: 'claude-local', nom: 'Claude Subscription', app: 'Claude Code', login: 'claude auth login', env: '', url: '' },
        { id: 'agy-local', nom: 'Antigravity Subscription', app: 'Antigravity', login: 'agy login', env: '', url: '' },
        // The remaining Workers. `worker`: its id on the Workers page; `api`: the catalogue provider that reaches the same models
        // without the CLI; `key`: where the CLI's own key is stored. ZCode only takes tasks.
        { id: 'gemini-local', nom: 'Gemini', app: 'Gemini CLI', worker: 'gemini', api: 'google', apiName: 'Google API', key: 'GEMINI_API_KEY', keyHint: 'kb.cli.key.gemini', logo: 'googlegemini', env: '', url: '' },
        { id: 'qwen-local', nom: 'Qwen', app: 'Qwen Code', worker: 'qwen', api: 'alibaba', apiName: 'Alibaba API', key: 'QWEN_TOKEN_PLAN_API_KEY', keyHint: 'kb.cli.key.qwen', logo: 'qwen', env: '', url: '' },
        { id: 'opencode-local', nom: 'OpenCode', app: 'OpenCode CLI', worker: 'opencode', api: 'opencode', apiName: 'OpenCode Zen', login: 'opencode auth login', logo: 'opencode', env: '', url: '' },
        { id: 'hermes-local', nom: 'Hermes', app: 'Hermes', worker: 'hermes', login: 'hermes model', env: '', url: '' },
        { id: 'zcode-local', nom: 'ZCode', app: 'ZCode', worker: 'zcode', tasksOnly: true, logo: 'zai', env: '', url: '' }
      ]
      const subscriptionFor = route => subscriptions.find(p => p.id === route)
      let KB_CAT_CHARGE = false
      const POPULAIRES = ['openai', 'anthropic', 'google', 'deepseek', 'groq', 'mistral', 'xai', 'openrouter', 'togetherai', 'fireworks-ai',
        'cerebras', 'perplexity', 'moonshotai', 'zhipuai', 'alibaba', 'nvidia', 'deepinfra', 'huggingface', 'vercel', 'github-models']
      const kbCatalogueFusion = (liste) => {
        const libres = new Set(PROV_CATALOG.filter((p) => p.libre === true).map((p) => p.id))
        const vus = new Set()
        const out = liste.map((p) => { vus.add(p.id); return { ...p, libre: libres.has(p.id) } })
        for (const c of PROV_CATALOG) if (!vus.has(c.id)) out.push({ id: c.id, nom: c.nom, env: c.env, url: c.url, doc: '', logo: c.logo || false, libre: c.libre === true, ...(Array.isArray(c.models) ? { models: c.models } : {}) })
        return out.sort((a, b) => a.nom.localeCompare(b.nom, 'en', { sensitivity: 'base' }))
      }
      const catDe = (slug) => KB_CATALOGUE.find((p) => p.id === slug) || null
      /** The catalogue entry (SVG logo available) that matches a route: exact id, else the longest id prefix. */
      const kbLogoEntree = (route) => {
        const r = String(route || '').toLowerCase()
        let best = null
        for (const p of KB_CATALOGUE) {
          if (p.logo !== true) continue
          if (r === p.id || r.indexOf(p.id + '-') === 0) { if (best === null || p.id.length > best.id.length) best = p }
        }
        return best
      }
      /** Logo chip for a catalogue slug: the local logo that matches it, otherwise the initial. */
      const LogoSlug = ({ slug, nom, taille }) => {
        const t = taille || 18
        const local = slug ? kbLogoLocalId(slug, KB_CATALOGUE) : null
        if (local !== null) return h(LogoMd, { id: local, nom: nom || slug, taille: t })
        return h('span', { className: 'kbmp-logo kbmp-logo-chip', style: { width: t + 6, height: t + 6, fontSize: Math.max(9, t - 6) } },
          String(nom || slug || '?').charAt(0).toUpperCase())
      }
      /** models.dev logo served by the host, painted as a mask: it takes the theme's colour (light/dark). */
      const LogoMd = ({ id, nom, taille }) => {
        const t = taille || 18
        const u = 'url(/kybernos-models/logo?id=' + encodeURIComponent(id) + ')'
        return h('span', { className: 'kbmp-logo kbmp-logo-mask', role: 'img', 'aria-label': nom || id, style: { width: t, height: t, WebkitMaskImage: u, maskImage: u } })
      }
      /** Rounded square tile carrying the logo (or the initial). */
      const LogoTile = ({ p, taille, tuile }) => {
        const t = taille || 16
        const inner = p.logo === true ? h(LogoMd, { id: p.id, nom: p.nom, taille: t })
          : (typeof p.logo === 'string' && p.logo !== '' ? h(LogoSlug, { slug: p.logo, nom: p.nom, taille: t })
            : h('span', { className: 'kbmp-tuile-init' }, String(p.nom || p.id).charAt(0).toUpperCase()))
        return h('span', { className: 'kbmp-tuile', style: { width: tuile || 28, height: tuile || 28 } }, inner)
      }
      /** Green « Free models · quota » badge, linking to the collection. */
      const BadgeFree = ({ slug, petit }) => {
        const lien = FREE_LINKS[slug]
        const cls = petit === true ? 'kbmp-free kbmp-free-sm' : 'kbmp-free'
        const contenu = [h('span', { key: 't', className: 'kbmp-free-t' }, m('kb.prov.free'))]
        if (lien) {
          contenu.push(h('a', { key: 'l', className: 'kbmp-free-lien', href: lien, target: '_blank', rel: 'noreferrer', title: m('kb.prov.free.lien') }, '↗'))
        }
        return h('span', { className: cls, title: m('kb.prov.free.titre'), 'data-kbm': 'prov-free' }, contenu)
      }
      const LogoProv = ({ route, taille }) => {
        const t = taille || 18
        if (route === chatRoute) return h(LogoMd, { id: 'openai', nom: chatName, taille: t })
        const ent = kbLogoEntree(route)
        if (ent !== null) return h(LogoMd, { id: ent.id, nom: route, taille: t })
        const slug = logoSlugDe(route)
        const local = slug === null ? null : kbLogoLocalId(slug, KB_CATALOGUE)
        if (local !== null) return h(LogoMd, { id: local, nom: route, taille: t })
        return h('span', { className: 'kbmp-logo kbmp-logo-chip', style: { width: t + 6, height: t + 6, fontSize: Math.max(9, t - 6) } },
          String(route).charAt(0).toUpperCase())
      }

      /** A count on a provider card as an icon and a number; what it counts is the tooltip (`data-tip`, drawn by CSS on hover and keyboard focus) and the accessible name. */
      const CardIcon = ({ icon, n, tip, kbm }) => h('span', { className: 'kbpv-ico', tabIndex: 0, role: 'img', 'data-tip': tip, 'aria-label': tip, 'data-kbm': kbm }, Ic(icon, 14), h('span', null, String(n)))

      // ═══ Providers tab ═══════════════════════════════════════════════════════════════
      // Cards all have one height: a line for the name, a line for the rest (tags, count, key), then the actions (menu, switch), always in sight.
      // Edit and Add open a side panel built like DSH's own editor: the key first, the rest
      // folded under "Customized settings", models as two fields (id + display name).
      const PV_PROTOS = [['openai-completions', 'kb.pv.proto.chat'], ['openai-responses', 'kb.pv.proto.resp'], ['anthropic-messages', 'kb.pv.proto.msgs']]
      /** A hand-declared route: what the engine's directory says (`declared`), else whatever models.dev does not carry. */
      const pvIsCustom = (route) => (kbPvIsObj(KBM.dir[route]) ? KBM.dir[route].declared === true : KB_CATALOGUE.every((p) => p.id !== route))
      const pvLabel = (route) => {
        if (route === chatRoute) return chatName
        if (subscriptionFor(route)) return subscriptionFor(route).nom
        const d = KBM.dir[route]
        // The engine's directory often names a provider by its own id ("openrouter"): that is the id again, not a name, so it does not stop the search for one.
        const engineName = kbPvIsObj(d) && typeof d.name === 'string' && d.name.trim() !== '' ? d.name : null
        if (engineName !== null && engineName.trim().toLowerCase() !== String(route).toLowerCase()) return engineName
        const prof = kbMOBJ(KBM.userProviders)[route]
        if (kbPvIsObj(prof) && typeof prof.displayName === 'string' && prof.displayName.trim() !== '') return prof.displayName
        // A provider the catalogue knows is named as the catalogue names it ("OpenRouter", "Anthropic"), not by its id ("openrouter"): the list
        // mixed proper names and raw ids.
        const known = catDe(route)
        if (known !== null && typeof known.nom === 'string' && known.nom.trim() !== '') return known.nom
        return engineName !== null ? engineName : route
      }
      const pvEditDraft = (route) => {
        const prof = kbPvIsObj(kbMOBJ(KBM.userProviders)[route]) ? KBM.userProviders[route] : {}
        const rows = Array.isArray(prof.models) ? prof.models.filter((x) => kbPvIsObj(x)).map((x) => ({ id: String(x.id || ''), name: typeof x.name === 'string' ? x.name : '' })) : []
        // `ck`, `cands`, `src`, `loadErr`, `pick`, `q`, `mst`: what the sheet learned (key check, the provider's list, the ticks, the custom models' checks); see PvSheetBody.
        return { key: '', voir: false, adv: false, name: typeof prof.displayName === 'string' ? prof.displayName : '', url: typeof prof.baseURL === 'string' ? prof.baseURL : '',
          proto: typeof prof.api === 'string' ? prof.api : 'openai-completions', models: rows, hadModels: Array.isArray(prof.models), touched: false, custom: pvIsCustom(route),
          ck: 'idle', ckStatus: 0, cands: null, src: null, loadErr: null, pick: null, q: '', mst: {}, newId: '', newDup: false, focusAdd: false }
      }
      const pvAddDraft = () => ({ tab: 'catalog', prov: null, id: '', name: '', url: '', proto: 'openai-completions', key: '', voir: false, models: [], adv: false, liste: true, q: '', act: 0 })

      const PvField = (props) => h('div', { className: 'kbpv-fld' },
        h('label', { className: 'kbpv-fl', htmlFor: props.id }, props.label),
        props.children,
        props.err ? h('span', { className: 'kbpv-err', role: 'alert' }, props.err) : (props.hint ? h('span', { className: 'kbpv-hint' }, props.hint) : null))

      /** The models of a draft: id and display name per row, delete, add — and "Fetch available models", which asks the
       *  engine what the provider serves and lets the user tick the ones to add (the native page's picker). */
      // `required`: the add form of a custom provider, which cannot be created with no model (nothing can default one):
      // the empty state then says so, in place of the « no models will be shown » of an edit.
      const PvModels = ({ d, set, custom, probe, blocked, slug, required }) => {
        const rows = d.models
        const [fp, setFp] = React.useState({ busy: false, err: null, cands: null, picked: {}, q: '', src: null })
        const [rf, setRf] = React.useState({ busy: false, msg: null, err: null })
        const setRows = (next) => set({ models: next, touched: true, restoreModels: false })
        const upd = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
        const askable = kbFetchAskable(probe)
        const close = () => setFp((st) => ({ ...st, cands: null, picked: {}, q: '' }))
        const open = fp.cands !== null
        React.useEffect(() => {
          if (open !== true) return undefined
          // Escape closes the picker and nothing else: window capture runs before the drawer's own document capture.
          const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close() } }
          window.addEventListener('keydown', key, true)
          return () => window.removeEventListener('keydown', key, true)
        }, [open])
        const ask = async () => {
          setFp((st) => ({ ...st, busy: true, err: null }))
          // A catalog route is answered by the provider's own endpoint first (a custom one is already asked over the wire by the engine).
          const out = await kbFetchRun(kbMApi(), probe, { live: custom !== true })
          if (out.kind === 'refused') {
            setFp((st) => ({ ...st, busy: false, err: out.unavailable === true ? m('kb.fetch.unavailable') : (out.timeout === true ? m('kb.fetch.timeout') : m('kb.fetch.err', { raison: out.message !== '' ? out.message : '—' })) }))
            return
          }
          if (out.models.length === 0) { setFp((st) => ({ ...st, busy: false, err: m('kb.fetch.empty') })); return }
          // A model outside the engine's catalog is tagged (and not ticked on opening): it is added as a custom model of this provider.
          const cands = out.live === true ? kbFetchTagUndescribed(out.models, out.described) : out.models
          setFp({ busy: false, err: null, cands, picked: kbFetchPreselect(cands, rows), q: '', src: out.live === true ? { live: true, url: out.url } : (out.live === false ? { live: false, why: out.why } : null) })
        }
        // « Refresh models »: ask the provider's own endpoint again and append what the draft does not have yet — no picker,
        // the rows already there keep everything but their name, which follows the live name when the provider renamed the
        // model (kbRefreshRenamedRows). A non-live answer (the engine's catalog) adds nothing and says why.
        const refresh = async () => {
          setRf({ busy: true, msg: null, err: null })
          const out = await kbFetchRun(kbMApi(), probe, { live: custom !== true })
          if (out.kind !== 'found' || out.live === false) {
            setRf({ busy: false, msg: null, err: out.live === false && out.why !== undefined ? m(out.why.key, out.why.vars) : m('kb.fetch.refresh.err', { raison: out.message !== undefined && out.message !== '' ? out.message : '—' }) })
            return
          }
          const cands = kbFetchTagUndescribed(out.models, out.described)
          const added = kbRefreshNewIds(rows.map((r) => String(r.id)), cands, [])
          const named = kbRefreshRenamedRows(rows, cands)
          const picked = {}
          for (const id of added) picked[id] = true
          let next = named.rows
          if (added.length > 0) next = kbFetchApply(next, cands, picked)
          if (next !== rows) setRows(next)
          setRf({ busy: false, err: null, msg: added.length > 0 ? m('kb.fetch.refresh.done', { n: added.length, ids: added.join(', ') }) : named.renamed.length > 0 ? m('kb.fetch.refresh.renamed', { n: named.renamed.length, ids: named.renamed.join(', ') }) : m('kb.fetch.refresh.none') })
        }
        const renderPicker = () => {
          const shown = kbFetchFilter(fp.cands, fp.q)
          const have = new Set(rows.map((r) => String(r.id).trim()))
          const free = shown.filter((c) => !have.has(c.id))
          const allOn = free.length > 0 && free.every((c) => fp.picked[c.id] === true)
          const n = fp.cands.filter((c) => fp.picked[c.id] === true && !have.has(c.id)).length
          const tick = (ids, on) => setFp((st) => { const picked = { ...st.picked }; for (const id of ids) { if (on) picked[id] = true; else delete picked[id] } return { ...st, picked } })
          return h('div', { className: 'kbm-mdl-root', 'data-kbm': 'fetch-dialog', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) close() } },
            h('div', { className: 'kbm-mdl-mask' }),
            h('div', { className: 'kbm-mdl-dialog kbmp-mdl kbpv-fetch', role: 'dialog', 'aria-modal': 'true', 'aria-label': m('kb.fetch.title') },
              h('div', { className: 'kbm-mdl-header' }, h('div', { className: 'kbm-mdl-title' }, m('kb.fetch.title'))),
              h('div', { className: 'kbm-mdl-body kbpv-fetch-body' },
                h('p', { className: 'kbpv-fetch-desc' }, m('kb.fetch.desc')),
                fp.src !== null && fp.src !== undefined
                  ? h('p', { className: fp.src.live === true ? 'kbpv-fetch-desc' : 'kbpv-fetch-note', role: 'status', 'data-kbm': 'fetch-source', 'data-kbm-live': fp.src.live === true ? '1' : '0' },
                    fp.src.live === true ? m('kb.fetch.src.live', { host: kbFetchHost(fp.src.url) }) : m('kb.fetch.src.catalog', { raison: m(fp.src.why.key, fp.src.why.vars) }))
                  : null,
                fp.cands.some((c) => c.undescribed === true) ? h('p', { className: 'kbpv-fetch-note', role: 'status', 'data-kbm': 'fetch-undescribed' }, m('kb.fetch.undescribed.note', { n: fp.cands.filter((c) => c.undescribed === true).length })) : null,
                custom === true ? null : h('p', { className: 'kbpv-fetch-note', 'data-kbm': 'fetch-replaces' }, m('kb.fetch.replaces', { slug: slug || '' })),
                h('div', { className: 'kbpv-fetch-bar' },
                  h('input', { type: 'search', className: 'kbm-in-input kbpv-in', 'data-kbm': 'fetch-search', autoFocus: true, placeholder: m('kb.fetch.search'), 'aria-label': m('kb.fetch.search'), value: fp.q, onChange: (ev) => { const q = ev.target.value; setFp((st) => ({ ...st, q })) } }),
                  h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kbm': 'fetch-all', disabled: free.length === 0, onClick: () => tick(free.map((c) => c.id), !allOn) }, allOn ? m('kb.fetch.none') : m('kb.fetch.all'))),
                shown.length === 0
                  ? h('p', { className: 'kbpv-hint', role: 'status', 'data-kbm': 'fetch-nomatch' }, m('kb.fetch.nomatch'))
                  : h('ul', { className: 'kbpv-fetch-list', 'data-kbm': 'fetch-list' }, shown.map((c) => {
                    const known = have.has(c.id)
                    const meta = known ? m('kb.fetch.known') : c.undescribed === true ? m('kb.fetch.undescribed') : [c.contextWindow !== undefined ? kbFetchSize(c.contextWindow) : null, c.input !== undefined && !(c.input.length === 1 && c.input[0] === 'text') ? c.input.join(' · ') : null].filter(Boolean).join(' · ')
                    return h('li', { key: c.id, 'data-kbm': 'fetch-row', 'data-kbm-id': c.id },
                      h('label', { className: 'kbpv-fetch-lab' + (known ? ' kbpv-fetch-known' : '') },
                        h('input', { type: 'checkbox', checked: known || fp.picked[c.id] === true, disabled: known, onChange: () => tick([c.id], fp.picked[c.id] !== true) }),
                        h('span', { className: 'kbpv-fetch-id', title: c.name !== undefined ? c.name : c.id }, c.id),
                        c.name !== undefined && c.name !== c.id ? h('span', { className: 'kbpv-fetch-nm' }, c.name) : null,
                        meta !== '' ? h('span', { className: 'kbpv-fetch-meta' }, meta) : null))
                  })),
                h('div', { className: 'kbpv-fetch-foot' },
                  h('span', { className: 'kbpv-hint', 'data-kbm': 'fetch-count' }, m('kb.fetch.count', { n, total: fp.cands.length })),
                  h('span', { className: 'kbpv-fetch-act' },
                    h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kbm': 'fetch-cancel', onClick: close }, m('kb.pv.cancel')),
                    h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kbm': 'fetch-adopt', disabled: n === 0, onClick: () => { setRows(kbFetchApply(rows, fp.cands, fp.picked)); close() } }, m('kb.fetch.adopt') + ' (' + String(n) + ')'))))))
        }
        const canRestore = custom !== true && d.restoreModels !== true && (d.hadModels === true || rows.length > 0)
        return h('div', { className: 'kbpv-fld', 'data-kbm': 'pv-models' },
          h('div', { className: 'kbpv-mhead' }, h('span', { className: 'kbpv-fl' }, m('kb.pv.models')),
            h('span', { className: 'kbpv-mact' },
              h('button', { type: 'button', className: 'kbpv-lnk', 'data-kbm': 'fetch-refresh', disabled: rf.busy === true || fp.busy === true || blocked !== null || !askable,
                title: blocked !== null ? blocked : (!askable ? m('kb.fetch.needsurl') : undefined), onClick: refresh }, rf.busy === true ? m('kb.fetch.refresh.busy') : m('kb.fetch.refresh')),
              canRestore ? h('button', { type: 'button', className: 'kbpv-lnk', 'data-kbm': 'fetch-restore', onClick: () => set({ models: [], touched: true, restoreModels: true }) }, m('kb.fetch.restore')) : null,
              h('button', { type: 'button', className: 'kbpv-lnk', 'data-kbm': 'fetch-open', disabled: fp.busy === true || blocked !== null || !askable,
                title: blocked !== null ? blocked : (!askable ? m('kb.fetch.needsurl') : undefined), onClick: ask }, fp.busy === true ? m('kb.fetch.busy') : m('kb.fetch.btn')))),
          fp.err !== null ? h('span', { className: 'kbpv-err', role: 'alert', 'data-kbm': 'fetch-err' }, fp.err) : null,
          rf.err !== null ? h('span', { className: 'kbpv-err', role: 'alert', 'data-kbm': 'refresh-err' }, rf.err) : null,
          rf.msg !== null ? h('span', { className: 'kbpv-hint', role: 'status', 'data-kbm': 'refresh-done' }, rf.msg) : null,
          rows.length === 0
            ? h('p', { className: required === true && d.restoreModels !== true ? 'kbpv-err' : 'kbpv-hint', 'data-kbm': d.restoreModels === true ? 'fetch-restored' : (required === true ? 'pv-models-required' : undefined) }, m(d.restoreModels === true ? 'kb.fetch.restored' : (custom ? (required === true ? 'kb.pv.err.models' : 'kb.pv.models.none') : 'kb.pv.models.catalog')))
            : h('div', { className: 'kbpv-mrows' }, rows.map((r, i) => h('div', { className: 'kbpv-mrow', key: i, 'data-kbm': 'pv-model-row' },
              h('input', { className: 'kbm-in-input kbpv-in kbpv-mono', placeholder: m('kb.pv.model.id'), 'aria-label': m('kb.pv.model.id') + ' ' + String(i + 1), value: r.id, onChange: (ev) => upd(i, 'id', ev.target.value) }),
              h('input', { className: 'kbm-in-input kbpv-in', placeholder: m('kb.pv.model.name'), 'aria-label': m('kb.pv.model.name') + ' ' + String(i + 1), value: r.name, onChange: (ev) => upd(i, 'name', ev.target.value) }),
              h('button', { type: 'button', className: 'kbpv-ib kbpv-ib-danger', 'aria-label': m('kb.pv.model.del', { n: i + 1 }), title: m('kb.pv.model.del', { n: i + 1 }), onClick: () => setRows(rows.filter((_, j) => j !== i)) }, Ic('trash', 15))))),
          // Rows exist but none has an ID yet: Create is still blocked, and the reason stays on screen.
          required === true && rows.length > 0 && kbPvRows(rows).length === 0 ? h('p', { className: 'kbpv-err', role: 'alert', 'data-kbm': 'pv-models-required' }, m('kb.pv.err.models')) : null,
          h('div', null, h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kbm': 'pv-model-add', onClick: () => setRows(rows.concat([{ id: '', name: '' }])) }, Ic('plus', 13), m('kb.pv.model.add'))),
          open ? renderPicker() : null)
      }

      /** The key and the models of one provider, in the sheet itself (no popup). Opening it asks the provider with the stored key; pasting a key asks again
       *  once the typing stops. The answer says whether the key works and lists every model the provider serves, ticked as the route serves them today.
       *  A custom model is checked in the background. Nothing here blocks Apply: the draft (`d`) carries the answers (`ck`, `cands`, `mst`) and the
       *  footer only changes its words. Plain calls from the panel would remount on every keystroke, so this is a component with its own effects. */
      const accountRequest = async (action, id) => {
        const res = await fetch('/kybernos-models/chatgpt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, id }) })
        const result = await res.json()
        if (!res.ok || !result.ok) throw new Error(result?.error === 'busy' ? 'chat-busy' : 'ChatGPT unavailable')
        return result
      }
      const ChatAccount = ({ ro, recheck }) => {
        const [state, update] = React.useState({ busy: true })
        const current = React.useRef(null)
        const run = async action => {
          const task = { id: crypto.randomUUID() }
          current.current = task
          update(s => ({ ...s, busy: true, error: false, url: null }))
          let failure = action === 'disconnect' ? 'kb.chat.disconnectFailed' : 'kb.chat.statusFailed'
          try {
            if (action === 'start') {
              failure = 'kb.chat.incomplete'
              task.login = true
              let result = await accountRequest('start', task.id)
              while (result.state === 'waiting' && current.current === task) {
                if (result.url && new URL(result.url).origin === 'https://auth.openai.com') update(s => ({ ...s, url: result.url }))
                await new Promise(resolve => setTimeout(resolve, 600))
                if (current.current !== task) return
                result = await accountRequest('poll', task.id)
              }
              if (result.state !== 'authorized') throw new Error('Login incomplete')
              failure = 'kb.chat.statusFailed'
            }
            const result = await accountRequest(action === 'disconnect' ? action : 'status')
            if (current.current !== task) return
            update({ connected: result.connected, error: result.available === false && 'kb.chat.oauthUnavailable' })
            if (action !== 'initial' && result.connected) recheck()
          } catch (error) {
            if (current.current === task) update({ error: error?.message === 'chat-busy' ? 'kb.chat.busy' : failure })
          } finally {
            if (task.login) accountRequest('cancel', task.id).catch(() => {})
            if (current.current === task) current.current = null
          }
        }
        const cancel = () => {
          const task = current.current
          current.current = null
          if (task?.login) accountRequest('cancel', task.id).catch(() => {})
        }
        React.useEffect(() => { run('initial'); return cancel }, [])
        const link = (text, fn) => h('button', { type: 'button', className: 'kbpv-lnk', disabled: ro, onClick: fn }, text)
        return h('div', { className: 'kbpv-fld', 'data-kbm': 'chatgpt-account' },
          h('span', { className: 'kbpv-fl' }, 'ChatGPT · OAuth'),
          state.busy ? h('div', { className: 'kbpv-ck', role: 'status' }, state.url ? h('a', { href: state.url, target: '_blank', rel: 'noopener noreferrer', className: 'kbpv-lnk' }, m('kb.chat.open')) : '…', current.current?.login ? link(m('kb.pv.cancel'), () => { cancel(); run('status') }) : null)
            : state.error ? h('div', { className: 'kbpv-ck kbpv-ck-refused', role: 'alert' }, m(state.error), link(m('kb.sh.ck.again'), () => run('status')), link(m('kb.chat.reconnect'), () => run('start')))
              : state.connected ? h('div', { className: 'kbpv-ck kbpv-ck-ok', role: 'status' }, m('kb.chat.saved'), link(m('kb.sh.ck.again'), () => run('status')), link(m('kb.chat.reconnect'), () => run('start')), link(m('kb.chat.disconnect'), () => { if (window.confirm(m('kb.chat.confirm'))) run('disconnect') }))
                : h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', disabled: ro, onClick: () => run('start') }, m('kb.chat.login')),
          h('details', { className: 'kbpv-hint' }, h('summary', { style: { cursor: 'pointer' } }, m('kb.chat.help')), m('kb.chat.note')))
      }
      const PvModelPicker = ({ shown, d, set, tick, pickNow, ro }) => [
        h('div', { key: 'bar', className: 'kbpv-fetch-bar' },
          h('input', { type: 'search', className: 'kbm-in-input kbpv-in', 'data-kbm': 'pv-search', placeholder: m('kb.fetch.search'), 'aria-label': m('kb.fetch.search'), value: d.q || '', onChange: (ev) => set({ q: ev.target.value }) }),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kbm': 'pv-sel-all', disabled: ro || shown.length === 0, onClick: () => tick(shown.map((c) => c.id), true) }, m('kb.sh.m.all')),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kbm': 'pv-sel-none', disabled: ro || shown.length === 0, onClick: () => tick(shown.map((c) => c.id), false) }, m('kb.sh.m.none'))),
        shown.length === 0
          ? h('p', { key: 'none', className: 'kbpv-hint', role: 'status', 'data-kbm': 'fetch-nomatch' }, m('kb.fetch.nomatch'))
          : h('ul', { key: 'list', className: 'kbpv-sm-list', 'data-kbm': 'pv-list' }, shown.map((c) => {
            const meta = c.undescribed === true ? m('kb.fetch.undescribed') : [c.contextWindow !== undefined ? kbFetchSize(c.contextWindow) : null, c.input !== undefined && !(c.input.length === 1 && c.input[0] === 'text') ? c.input.join(' · ') : null].filter(Boolean).join(' · ')
            return h('li', { key: c.id, 'data-kbm': 'pv-row', 'data-kbm-id': c.id },
              h('label', { className: 'kbpv-sm' },
                h('input', { type: 'checkbox', className: 'kbpv-cbx', checked: pickNow[c.id] === true, disabled: ro, onChange: () => tick([c.id], pickNow[c.id] !== true) }),
                h('span', { className: 'kbpv-sm-id', title: c.name !== undefined ? c.name : c.id }, c.id),
                c.name !== undefined && c.name !== c.id ? h('span', { className: 'kbpv-sm-nm' }, c.name) : null,
                meta !== '' ? h('span', { className: 'kbpv-sm-meta' }, meta) : null))
          }))]
      const PvSheetBody = ({ d, set, route, keyState, custom, ro, served }) => {
        const dRef = React.useRef(d)
        dRef.current = d
        const seq = React.useRef(0)
        const lastTyped = React.useRef('')
        const stored = keyState === 'ok'
        const keyless = keyState === 'none'
        const typed = String(d.key || '').trim()
        const fallback = KBM.models.filter((mo) => mo.route === route).map((mo) => ({ id: mo.id, name: typeof mo.name === 'string' && mo.name !== mo.id ? mo.name : undefined }))
        const check = async (typedKey) => {
          const mine = ++seq.current
          set({ ck: 'checking', loadErr: null })
          const probe = kbFetchProbe(route, { ...dRef.current, key: typedKey })
          const res = await kbSheetCheck(kbMApi(), probe, { keyed: typedKey !== '' || stored })
          if (mine !== seq.current) return
          set({ ck: res.ck, ckStatus: res.status, cands: res.cands, src: res.src, loadErr: res.err })
        }
        const checkRef = React.useRef(check)
        checkRef.current = check
        const [rf, setRf] = React.useState({ busy: false, msg: null, err: null })
        // « Refresh models »: ask again, tick what appeared since the sheet opened (added as custom models when the engine does
        // not describe them), and say their ids. What was already ticked or unticked stays as the person left it.
        const refreshSheet = async () => {
          const cur = dRef.current
          const mine = ++seq.current
          setRf({ busy: true, msg: null, err: null })
          set({ ck: 'checking', loadErr: null })
          const res = await kbSheetCheck(kbMApi(), kbFetchProbe(route, { ...cur, key: typed }), { keyed: typed !== '' || stored })
          if (mine !== seq.current) return
          if (res.cands === null) {
            set({ ck: res.ck, ckStatus: res.status, loadErr: res.err })
            setRf({ busy: false, msg: null, err: m(res.err.key, res.err.vars) })
            return
          }
          const before = (Array.isArray(cur.cands) ? cur.cands : fallback).map((c) => c.id)
          const have = (Array.isArray(cur.models) ? cur.models : []).map((r) => String(r.id || '').trim())
          const added = kbRefreshNewIds(before, res.cands, have)
          const named = kbRefreshRenamedRows(cur.models, res.cands)
          const pickNowBefore = kbSheetPick(cur, served, Array.isArray(cur.cands) ? cur.cands : list)
          const pick = { ...pickNowBefore }
          for (const id of added) pick[id] = true
          set({ ck: res.ck, ckStatus: res.status, cands: res.cands, src: res.src, loadErr: res.err, pick, ...(named.renamed.length > 0 ? { models: named.rows, touched: true } : {}) })
          setRf({ busy: false, err: null, msg: added.length > 0 ? m('kb.fetch.refresh.done', { n: added.length, ids: added.join(', ') }) : named.renamed.length > 0 ? m('kb.fetch.refresh.renamed', { n: named.renamed.length, ids: named.renamed.join(', ') }) : m('kb.fetch.refresh.none') })
        }
        // Opening: the stored key (or none, for a route that names no key) is checked and the list fetched; a missing key waits for the paste.
        React.useEffect(() => {
          if (keyState !== 'missing') checkRef.current('')
          return () => { seq.current += 1 }
        }, [route])
        // Pasting: checked once the typing stops. Emptying the field goes back to the stored key.
        React.useEffect(() => {
          const prev = lastTyped.current
          lastTyped.current = typed
          if (typed.length >= 8) {
            seq.current += 1
            set({ ck: 'checking', loadErr: null })
            const t = setTimeout(() => checkRef.current(typed), 650)
            return () => clearTimeout(t)
          }
          if (typed === '' && prev !== '') {
            seq.current += 1
            if (keyState !== 'missing') checkRef.current('')
            else set({ ck: 'idle', cands: null, src: null, loadErr: null })
          }
          return undefined
        }, [typed])

        const list = Array.isArray(d.cands) ? d.cands : fallback
        const pickNow = kbSheetPick(d, served, list)
        const shown = kbFetchFilter(list, d.q || '')
        const ids = new Set(list.map((c) => c.id))
        const own = (Array.isArray(d.models) ? d.models : []).filter((r) => String(r.id).trim() !== '' && !ids.has(String(r.id).trim()))
        const mst = d.mst || {}
        const nOn = list.filter((c) => pickNow[c.id] === true).length + own.length
        const tick = (many, on) => set((cur) => {
          const next = { ...kbSheetPick(cur, served, list) }
          for (const id of many) { if (on) next[id] = true; else delete next[id] }
          return { pick: next, cands: Array.isArray(cur.cands) ? cur.cands : list, restoreModels: false }
        })
        const probeOwn = async (id) => {
          const usable = stored && typed === '' && d.ck !== 'refused'
          const st = usable ? await kbSheetProbe(route, id) : 'later'
          set((cur) => (cur.mst !== undefined && cur.mst[id] !== undefined ? { mst: { ...cur.mst, [id]: st } } : {}))
        }
        const addOwn = () => {
          const id = String(d.newId || '').trim()
          if (id === '') return
          if (ids.has(id)) { tick([id], true); set({ newId: '', newDup: false }); return }
          if (own.some((r) => String(r.id).trim() === id)) { set({ newDup: true }); return }
          set((cur) => ({ models: (Array.isArray(cur.models) ? cur.models : []).concat([{ id, name: '' }]), touched: true, newId: '', newDup: false, restoreModels: false, mst: { ...(cur.mst || {}), [id]: 'checking' } }))
          probeOwn(id)
        }
        const dropOwn = (id) => set((cur) => {
          const next = { ...(cur.mst || {}) }
          delete next[id]
          return { models: (Array.isArray(cur.models) ? cur.models : []).filter((r) => String(r.id).trim() !== id), touched: true, mst: next }
        })

        // ── the key and what the provider said about it ──
        const found = Array.isArray(d.cands) ? d.cands.length : 0
        const ckText = d.ck === 'checking' ? m('kb.sh.ck.checking')
          : d.ck === 'ok' ? (keyless ? m('kb.sh.ck.keyless', { n: found }) : m(found === 1 ? 'kb.sh.ck.ok1' : 'kb.sh.ck.ok', { n: found }))
            : d.ck === 'listed' ? m('kb.sh.ck.listed', { n: found })
              : d.ck === 'refused' ? m('kb.sh.ck.refused', { status: d.ckStatus || '' })
                : d.ck === 'unreachable' ? m('kb.sh.ck.unreachable')
                  : d.ck === 'unknown' ? m('kb.sh.ck.unknown') : null
        const ckIcon = d.ck === 'checking' ? h('span', { className: 'kbpv-spin', 'aria-hidden': 'true' })
          : (d.ck === 'ok' ? Ic('check', 14) : (d.ck === 'listed' ? Ic('info', 14) : Ic('alert', 14)))
        const keyBlock = h(PvField, { id: 'pv-key', label: m('kb.prov.add.cle.label'), hint: m('kb.prov.add.cle.note') },
          h('span', { className: 'kbpv-keyrow' },
            h('input', { id: 'pv-key', className: 'kbm-in-input kbpv-in', type: d.voir === true ? 'text' : 'password', autoComplete: 'off', spellCheck: false, 'data-kbm': 'pv-key',
              placeholder: m(stored ? 'kb.pv.key.ph.set' : 'kb.pv.key.ph.blank'), value: d.key, onChange: (ev) => set({ key: ev.target.value }) }),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', tabIndex: -1, onClick: () => set({ voir: d.voir !== true }) }, m(d.voir === true ? 'kb.prov.add.cle.cacher' : 'kb.prov.add.cle.voir'))),
          ckText === null ? null : h('span', { className: 'kbpv-ck kbpv-ck-' + d.ck, role: 'status', 'data-kbm': 'pv-ck', 'data-kbm-state': d.ck },
            ckIcon, h('span', null, ckText),
            d.ck !== 'checking' && (stored || typed !== '') ? h('button', { type: 'button', className: 'kbpv-lnk', 'data-kbm': 'pv-recheck', onClick: () => checkRef.current(typed) }, m('kb.sh.ck.again')) : null))

        // ── the models ──
        const canRestore = custom !== true && d.restoreModels !== true && d.hadModels === true
        const loading = d.ck === 'checking' && list.length === 0
        const listBlock = loading ? h('p', { className: 'kbpv-hint', role: 'status', 'data-kbm': 'pv-loading' }, m('kb.sh.m.load'))
          : (list.length === 0
            ? h('p', { className: d.loadErr ? 'kbpv-err' : 'kbpv-hint', role: d.loadErr ? 'alert' : undefined, 'data-kbm': d.loadErr ? 'fetch-err' : 'pv-nolist' },
              d.loadErr ? m(d.loadErr.key, d.loadErr.vars) : m(keyState === 'missing' && typed === '' ? 'kb.sh.m.nokey' : (custom === true ? 'kb.pv.models.none' : 'kb.pv.models.catalog')))
            : h(PvModelPicker, { shown, d, set, tick, pickNow, ro }))
        const srcNote = d.src !== null && d.src !== undefined && d.src.live === false && ['refused', 'unreachable'].indexOf(d.ck) < 0 && list.length > 0
          ? h('p', { className: 'kbpv-fetch-note', role: 'status', 'data-kbm': 'fetch-source', 'data-kbm-live': '0' }, m('kb.fetch.src.catalog', { raison: m(d.src.why.key, d.src.why.vars) })) : null
        const ownBlock = own.length === 0 ? null : h('div', { className: 'kbpv-fld', 'data-kbm': 'pv-own' },
          h('span', { className: 'kbpv-fl' }, m('kb.sh.m.own')),
          h('ul', { className: 'kbpv-sm-list' }, own.map((r) => {
            const id = String(r.id).trim()
            const st = mst[id]
            return h('li', { key: id, className: 'kbpv-own', 'data-kbm': 'pv-own-row', 'data-kbm-id': id },
              st === undefined ? h('i', { className: 'kbpv-md kbpv-md-none', 'aria-hidden': 'true' }) : h('i', { className: 'kbpv-md kbpv-md-' + st, role: 'img', title: m('kb.sh.st.' + st), 'aria-label': m('kb.sh.st.' + st), 'data-kbm': 'pv-own-state', 'data-kbm-state': st }),
              h('span', { className: 'kbpv-sm-id', title: r.name ? r.name : id }, id),
              h('button', { type: 'button', className: 'kbpv-ib kbpv-ib-danger', 'data-kbm': 'pv-own-del', 'aria-label': m('kb.sh.m.own.del', { id }), title: m('kb.sh.m.own.del', { id }), onClick: () => dropOwn(id) }, Ic('trash', 15)))
          })))
        const modelsBlock = h('div', { className: 'kbpv-fld', 'data-kbm': 'pv-models' },
          h('div', { className: 'kbpv-mhead' }, h('span', { className: 'kbpv-fl' }, m('kb.pv.models')),
            h('span', { className: 'kbpv-mact' },
              h('button', { type: 'button', className: 'kbpv-lnk', 'data-kbm': 'fetch-refresh', disabled: rf.busy === true || ro === true || (keyState === 'missing' && typed === ''), onClick: refreshSheet }, rf.busy === true ? m('kb.fetch.refresh.busy') : m('kb.fetch.refresh')),
              canRestore ? h('button', { type: 'button', className: 'kbpv-lnk', 'data-kbm': 'fetch-restore', onClick: () => set({ models: [], touched: true, pick: null, restoreModels: true, mst: {} }) }, m('kb.fetch.restore')) : null,
              list.length + own.length > 0 ? h('span', { className: 'kbpv-hint', 'data-kbm': 'pv-sel-count' }, m('kb.sh.m.sel', { a: nOn, b: list.length + own.length })) : null)),
          rf.err !== null ? h('p', { className: 'kbpv-err', role: 'alert', 'data-kbm': 'refresh-err' }, rf.err) : null,
          rf.msg !== null ? h('p', { className: 'kbpv-hint', role: 'status', 'data-kbm': 'refresh-done' }, rf.msg) : null,
          d.restoreModels === true ? h('p', { className: 'kbpv-hint', 'data-kbm': 'fetch-restored' }, m('kb.fetch.restored')) : null,
          d.src !== null && d.src !== undefined && d.src.live === true ? h('p', { className: 'kbpv-hint', role: 'status', 'data-kbm': 'fetch-source', 'data-kbm-live': '1' }, m('kb.fetch.src.live', { host: kbFetchHost(d.src.url) })) : null,
          srcNote,
          listBlock)
        const addBlock = h('div', { className: 'kbpv-fld', 'data-kbm': 'pv-custom-add' },
          h('span', { className: 'kbpv-fl' }, m('kb.sh.c.title')),
          h('div', { className: 'kbpv-addrow' },
            h('input', { className: 'kbm-in-input kbpv-in kbpv-mono', 'data-kbm': 'pv-new-id', placeholder: m('kb.pv.model.id'), 'aria-label': m('kb.sh.c.title'), autoComplete: 'off', spellCheck: false, autoFocus: d.focusAdd === true,
              value: d.newId || '', onChange: (ev) => set({ newId: ev.target.value, newDup: false }), onKeyDown: (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); addOwn() } } }),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kbm': 'pv-new-add', disabled: String(d.newId || '').trim() === '' || ro, onClick: addOwn }, Ic('plus', 13), m('kb.sh.c.add'))),
          d.newDup === true ? h('span', { className: 'kbpv-err', role: 'alert', 'data-kbm': 'pv-new-dup' }, m('kb.sh.c.dup')) : h('p', { className: 'kbpv-hint' }, m('kb.sh.c.hint')))
        if (route === chatRoute) return h(React.Fragment, null, h(ChatAccount, { ro, recheck: () => checkRef.current('') }), modelsBlock, ownBlock)
        return h(React.Fragment, null, keyBlock, modelsBlock, ownBlock, addBlock)
      }

      /** The catalog of a DeepSeek adapter: id, display name, context window, max output tokens, image input, delete. The rows are
       *  the full records, so what this page does not show (description, system-prompt and tool update modes) travels with them. */
      const DsModels = ({ d, set, inherited, defaults }) => {
        const rows = d.rows
        const bad = d.touched === true && d.restoreModels !== true ? kbDsValidate(rows) : null
        const setRows = (next) => set({ rows: next, touched: true, restoreModels: false })
        const upd = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
        const cap = (i, field) => {
          const key = String(i) + ':' + field
          if (d.buf !== undefined && d.buf[key] !== undefined) return d.buf[key]
          return rows[i][field] === undefined ? '' : kbDsFormatCapacity(rows[i][field])
        }
        const setCap = (i, field, text) => set({ rows: rows.map((r, j) => (j === i ? { ...r, [field]: kbDsParseCapacity(text) } : r)), buf: { ...(d.buf || {}), [String(i) + ':' + field]: text }, touched: true, restoreModels: false })
        const canRestore = d.restoreModels !== true && (d.overridden === true || d.touched === true)
        return h('div', { className: 'kbpv-fld', 'data-kbm': 'ds-models' },
          h('div', { className: 'kbpv-mhead' }, h('span', { className: 'kbpv-fl' }, m('kb.pv.models')),
            h('span', { className: 'kbpv-mact' },
              canRestore ? h('button', { type: 'button', className: 'kbpv-lnk', 'data-kbm': 'ds-restore', onClick: () => set({ rows: kbDsRows(inherited), buf: {}, touched: false, restoreModels: true }) }, m('kb.fetch.restore')) : null)),
          d.restoreModels === true ? h('p', { className: 'kbpv-hint', 'data-kbm': 'ds-restored' }, m('kb.fetch.restored')) : null,
          bad !== null ? h('span', { className: 'kbpv-err', role: 'alert', 'data-kbm': 'ds-err' }, m('kb.ds.err.row', { n: bad.index + 1, why: m(bad.key) })) : null,
          h('div', { className: 'kbpv-mrows' }, rows.map((r, i) => h('div', { className: 'kbpv-dsrow', key: i, 'data-kbm': 'ds-row' },
            h('input', { className: 'kbm-in-input kbpv-in kbpv-mono', placeholder: m('kb.pv.model.id'), 'aria-label': m('kb.pv.model.id') + ' ' + String(i + 1), value: typeof r.id === 'string' ? r.id : '', onChange: (ev) => upd(i, { id: ev.target.value }) }),
            h('input', { className: 'kbm-in-input kbpv-in', placeholder: m('kb.pv.model.name'), 'aria-label': m('kb.pv.model.name') + ' ' + String(i + 1), value: typeof r.name === 'string' ? r.name : '', onChange: (ev) => upd(i, { name: ev.target.value === '' ? undefined : ev.target.value }) }),
            h('button', { type: 'button', className: 'kbpv-ib kbpv-ib-danger', 'aria-label': m('kb.pv.model.del', { n: i + 1 }), title: m('kb.pv.model.del', { n: i + 1 }), onClick: () => set({ rows: rows.filter((_, j) => j !== i), buf: {}, touched: true, restoreModels: false }) }, Ic('trash', 15)),
            h('div', { className: 'kbpv-dsopts' },
              h('label', { className: 'kbpv-dscap' }, h('span', null, m('kb.ds.ctx')),
                h('input', { className: 'kbm-in-input kbpv-in', 'data-kbm': 'ds-ctx', placeholder: defaults.ctx, value: cap(i, 'contextWindow'), onChange: (ev) => setCap(i, 'contextWindow', ev.target.value) })),
              h('label', { className: 'kbpv-dscap' }, h('span', null, m('kb.ds.max')),
                h('input', { className: 'kbm-in-input kbpv-in', 'data-kbm': 'ds-max', placeholder: defaults.max, value: cap(i, 'maxTokens'), onChange: (ev) => setCap(i, 'maxTokens', ev.target.value) })),
              h('label', { className: 'kbpv-dsimg' },
                h('input', { type: 'checkbox', 'data-kbm': 'ds-img', checked: kbDsHasImage(r), onChange: (ev) => upd(i, kbDsSetImage(r, ev.target.checked)) }), h('span', null, m('kb.ds.image'))))))),
          h('div', null, h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kbm': 'ds-model-add', onClick: () => setRows(rows.concat([{ id: '', inputModalities: ['text'] }])) }, Ic('plus', 13), m('kb.pv.model.add'))))
      }

      // KB-TRAP-PURE-BEGIN
      /** Where Tab goes inside a dialog, so the focus never leaves it (A3-40): the element to focus, or null to let the
       *  browser take the next step by itself. `items` are the tabbable elements in order; an `active` that is not among
       *  them (focus outside the dialog, or on its frame) is brought back in at the end the key is heading for. Pure. */
      const kbTrapTarget = (items, active, shift) => {
        if (!Array.isArray(items) || items.length === 0) return null
        const i = items.indexOf(active)
        if (shift === true) return i <= 0 ? items[items.length - 1] : null
        return i === -1 || i === items.length - 1 ? items[0] : null
      }
      // KB-TRAP-PURE-END
      const KB_TABBABLE = 'a[href],button,input,select,textarea,[tabindex]'
      const kbTabbables = (box) => Array.from(box.querySelectorAll(KB_TABBABLE)).filter((el) => el.disabled !== true && el.tabIndex >= 0 && el.type !== 'hidden' && el.getClientRects().length > 0)
      const PvDrawer = ({ label, onClose, children, footer, head, variant }) => {
        const boxRef = React.useRef(null)
        React.useEffect(() => {
          // Captured first so that DSH, which also listens for Escape, does not close Settings under the panel. Tab stays
          // inside the panel: its overlay is modal, and the page behind it must not be reachable from the keyboard.
          const key = (ev) => {
            if (ev.key === 'Escape') { ev.stopPropagation(); onClose() }
            else if (ev.key === 'Tab' && boxRef.current !== null) {
              const to = kbTrapTarget(kbTabbables(boxRef.current), document.activeElement, ev.shiftKey)
              if (to !== null) { ev.preventDefault(); to.focus() }
            }
          }
          document.addEventListener('keydown', key, true)
          return () => document.removeEventListener('keydown', key, true)
        }, [onClose])
        // The element that had the focus before the panel opened (read during the first render, before the panel's own
        // autofocus): the focus goes back to it when the panel closes.
        const openerRef = React.useRef(undefined)
        if (openerRef.current === undefined) openerRef.current = document.activeElement
        React.useEffect(() => () => {
          const opener = openerRef.current
          try { if (opener !== null && opener !== undefined && typeof opener.focus === 'function' && document.contains(opener)) opener.focus() } catch (e) { /* focus is a courtesy */ }
        }, [])
        return h('div', { className: 'kbpv-layer', 'data-kbm': 'pv-drawer', 'data-variant': variant },
          h('div', { className: 'kbpv-mask', onMouseDown: onClose }),
          h('div', { className: 'kbpv-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': label, tabIndex: -1, ref: boxRef },
            h('header', null, head, h('button', { type: 'button', className: 'kbpv-ib', 'aria-label': m('kb.pv.close'), onClick: onClose }, Ic('x', 16))),
            h('div', { className: 'kbpv-body' }, children),
            h('footer', null, footer)))
      }

      // ── The Workers' CLIs: install, key and tasks. The routes are those of the Workers page (kybernos-workers); without that
      // bundle nothing answers, and the drawer keeps its plain sentences. ──
      const workerPost = async (path, body) => {
        try {
          const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
          return await res.json()
        } catch { return { ok: false, error: 'network' } }
      }
      const workerRow = async (worker) => {
        try {
          const res = await fetch('/kybernos-workers/state', { cache: 'no-store', headers: { accept: 'application/json' } })
          const data = await res.json()
          const row = data?.ok === true && Array.isArray(data.workers) ? data.workers.find(w => w.id === worker) : undefined
          return row ? { ...row, profil: data.profil } : null
        } catch { return null }
      }
      const CliInstall = ({ provider, ro, again }) => {
        const { app, worker } = provider
        const [row, setRow] = React.useState(null)
        const [step, setStep] = React.useState('')
        const read = async (first) => {
          const next = await workerRow(worker)
          setRow(next)
          const job = next?.job
          if (job?.phase === 'running') setStep('run')
          else if (!first && job?.phase === 'done') { setStep(job.surLePath === false ? 'path' : ''); again() }
          else if (!first && job) setStep('ko')
        }
        React.useEffect(() => { void read(true) }, [])
        React.useEffect(() => {
          if (step !== 'run') return undefined
          const t = setInterval(() => { void read(false) }, 1500)
          return () => clearInterval(t)
        }, [step])
        const install = row?.install
        if (!install || install.possible !== true) return null
        const go = async () => {
          setStep('run')
          const r = await workerPost('/kybernos-workers/install', { worker, command: install.cmd })
          if (r.ok !== true) { if (r.error === 'already-installed') { setStep(''); again() } else setStep('ko') }
        }
        const says = { run: 'kb.cli.install.run', ko: 'kb.cli.install.ko', path: 'kb.cli.install.path' }[step]
        return h('div', { className: 'kbpv-fld', 'data-ky-cli': 'install' },
          says ? h('p', { className: step === 'ko' ? 'kbpv-err' : 'kbpv-hint', role: 'status' }, m(says, { app })) : null,
          step === 'ask' ? h('div', { className: 'kbpv-hint' }, m('kb.cli.install.ask'), h('br'), h('code', null, install.cmd)) : null,
          step === 'run' || step === 'path' ? null : h('span', { className: 'kbpv-mact' },
            step === 'ask' ? h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', onClick: () => setStep('') }, m('kb.pv.cancel')) : null,
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-primary', 'data-ky-cli-action': 'install', disabled: ro, onClick: step === 'ask' ? go : () => setStep('ask') }, m(step === 'ask' ? 'kb.cli.install.go' : 'kb.cli.install', { app }))))
      }
      const CliKey = ({ provider, ro, connected, again }) => {
        const { app, key, keyHint } = provider
        const [value, setValue] = React.useState('')
        const [open, setOpen] = React.useState(false)
        const [state, setState] = React.useState('')
        if (connected && !open) return h('button', { type: 'button', className: 'kbpv-lnk', style: { alignSelf: 'flex-start' }, disabled: ro, 'data-ky-cli-action': 'replace-key', onClick: () => setOpen(true) }, m('kb.cli.key.replace'))
        const save = async () => {
          setState('busy')
          const api = kbMApi()
          const stored = api !== null && await kbPvCredential(api, key, value.trim())
          setState(stored ? '' : 'ko')
          if (stored) { setValue(''); setOpen(false); again() }
        }
        return h(PvField, { id: 'ky-cli-key', label: m('kb.cli.key', { app }), hint: m(keyHint), err: state === 'ko' ? m('kb.cli.key.fail') : null },
          h('span', { className: 'kbpv-keyrow' },
            h('input', { id: 'ky-cli-key', className: 'kbm-in-input kbpv-in', type: 'password', autoComplete: 'off', spellCheck: false, disabled: ro, placeholder: m('kb.prov.add.cle.ph'), value, onChange: ev => setValue(ev.target.value) }),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-ky-cli-action': 'save-key', disabled: ro || state === 'busy' || value.trim().length < 8, onClick: save }, m('kb.cli.key.save'))))
      }
      // Unlike the rest of the drawer these two switches write at once: they belong to the Workers page, which has no draft here.
      const CliTasks = ({ provider, ro }) => {
        const { app, worker, tasksOnly } = provider
        const [row, setRow] = React.useState(null)
        const [busy, setBusy] = React.useState(false)
        const [failed, setFailed] = React.useState(false)
        const read = async () => setRow(await workerRow(worker))
        React.useEffect(() => { void read() }, [])
        if (!row) return null
        const line = row.ligne
        // A tool line written by hand in the profile stays under the person's own control.
        const locked = ro || busy || (line != null && line.nous !== true)
        const on = row.connexion === true && (tasksOnly === true || line?.expose === true)
        const background = on && line?.arrierePlan === true
        const set = async (expose, bg) => {
          setBusy(true); setFailed(false)
          const profile = row.profil
          let r = { ok: true }
          if (tasksOnly) r = await workerPost('/kybernos/tools/apply', { family: worker, profile, action: expose ? (row.desactivee ? 'enable' : 'install') : 'disable' })
          else {
            if (expose && row.connexion !== true) r = await workerPost('/kybernos-workers/activate', { worker, profile })
            if (r.ok === true) r = await workerPost('/kybernos-workers/policy', { worker, expose, background: expose && bg, profile })
          }
          setFailed(r.ok !== true)
          await read()
          setBusy(false)
        }
        const zone = (name, title, text, value, off, act) => h('div', { className: 'kbpv-z' }, h('div', null, h('b', null, title), h('span', null, text)),
          h('button', { type: 'button', role: 'switch', 'aria-label': title, 'aria-checked': value, 'data-ky-cli-switch': name, className: 'kbpv-sw' + (value ? ' on' : ''), disabled: off, onClick: act }, h('span', { className: 'kbpv-sw-k' })))
        return h('div', { className: 'kbpv-fld', 'data-ky-cli': 'tasks' },
          h('span', { className: 'kbpv-fl' }, m('kb.cli.tasks')),
          h('div', { className: 'kbpv-zone' },
            zone('task', m('kb.cli.task'), m('kb.cli.task.d', { app }), on, locked, () => set(!on, false)),
            tasksOnly ? null : zone('background', m('kb.cli.bg'), m('kb.cli.bg.d'), background, locked || !on, () => set(true, !background))),
          h('p', { className: failed ? 'kbpv-err' : 'kbpv-hint', role: failed ? 'alert' : undefined }, m(failed ? 'kb.cli.tasks.ko' : 'kb.cli.tasks.now')))
      }
      const TasksDrawer = ({ provider, ro, close }) => h(PvDrawer, {
        label: provider.nom, variant: 'subscription', onClose: close,
        head: h('span', { className: 'kbpv-dh' }, h(LogoTile, { p: provider }), h('span', { className: 'kbpv-dt' }, provider.nom)),
        footer: h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', onClick: close }, m('kb.pv.close'))
      }, h('p', { className: 'kbpv-hint' }, m('kb.way.tasks', { app: provider.app })), h(CliTasks, { provider, ro }))

      /** The switch of a subscription's card: the one of its drawer, written at once. What it cannot switch on without the person (not installed, signed out,
       *  no model) opens the drawer, which says what is missing. `on`: its CLI serves models; `apiRoute`: only its API way is on. */
      const SubscriptionSwitch = ({ p, ro, on, apiRoute, open, offApi }) => {
        const [busy, setBusy] = React.useState(false)
        const [row, setRow] = React.useState(null)
        const [failed, setFailed] = React.useState(false)
        // A Worker that only takes tasks has no models: its switch is « Give it tasks ».
        const read = async () => { const next = await workerRow(p.worker); setRow(next); return next }
        React.useEffect(() => { if (p.tasksOnly === true && KBM.live === true) void read() }, [])
        const post = async (body) => {
          const res = await fetch('/kybernos-models/subscriptions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: p.id, ...body }) })
          const data = await res.json()
          if (!res.ok || data?.ok !== true) throw new Error('subscription')
          return data
        }
        const flip = async () => {
          if (apiRoute !== null) { offApi(apiRoute); return }
          setBusy(true); setFailed(false)
          try {
            if (p.tasksOnly === true) {
              const now = await read()
              if (now === null || (now.ligne != null && now.ligne.nous !== true)) { open(); return }
              const r = await workerPost('/kybernos/tools/apply', { family: p.worker, profile: now.profil, action: now.connexion === true ? 'disable' : (now.desactivee ? 'enable' : 'install') })
              if (r.ok !== true) throw new Error('worker')
              await read()
              return
            }
            const now = await post({ action: 'status' })
            const ids = now.models.map((x) => x.id)
            const kept = now.selected.filter((id) => ids.length === 0 || ids.includes(id))
            const selected = !on && kept.length === 0 ? ids : kept
            if (!on && !(now.installed === true && now.connected === true && now.supported === true && selected.length > 0)) { open(); return }
            await post({ action: 'save', enabled: !on, selected })
            kbMRefresh()
          } catch (e) { setFailed(true) } finally { setBusy(false) }
        }
        return h(CardSwitch, { on: on || apiRoute !== null || (p.tasksOnly === true && row?.connexion === true), name: p.nom, kbm: 'sub-switch', busy, locked: ro, why: failed ? m('kb.sub.fail') : undefined, onClick: () => { void flip() } })
      }

      // The official CLI owns authentication. Never request a login token or log out the local user.
      const SubscriptionDrawer = ({ provider, ro, close, done, way }) => {
        const { id, app, nom, login, worker, key } = provider
        const [draft, setDraft] = React.useState(null)
        const [busy, setBusy] = React.useState('status')
        const [error, setError] = React.useState('')
        const [guide, setGuide] = React.useState(false)
        const [query, setQuery] = React.useState('')
        const pending = React.useRef(null)
        const writing = busy === 'save' || busy === 'delete'
        const locked = ro || !!busy
        const ready = draft?.installed === true && draft.connected === true && draft.supported === true
        const canSave = !locked && draft && (draft.enabled ? ready && draft.selected.length > 0 : ready || draft.wasEnabled)
        const request = async action => {
          if (action !== 'status' && (locked || !draft || (action === 'save' && !canSave))) return
          if (action === 'delete' && !window.confirm(m('kb.sub.confirm', { name: nom }))) return
          pending.current?.abort()
          const ctl = new AbortController()
          pending.current = ctl
          setBusy(action); setError('')
          try {
            const body = { provider: id, action }
            if (action === 'save') Object.assign(body, { enabled: draft.enabled, selected: draft.selected })
            const res = await fetch('/kybernos-models/subscriptions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal })
            const data = await res.json()
            if (ctl.signal.aborted) return
            if (!res.ok || data?.ok !== true) throw new Error('subscription')
            if (action !== 'status') {
              kbMRefresh()
              done(m(action === 'delete' ? 'kb.sub.removed' : 'kb.pv.saved'))
              return
            }
            const models = data.models.filter(row => typeof row?.id === 'string' && row.id).map(row => ({ id: row.id, name: typeof row.name === 'string' ? row.name : row.id }))
            const ids = new Set(models.map(row => row.id))
            const preserve = draft?.connected && data.connected && draft.plan === data.plan && data.supported === true
            const selected = (preserve ? draft.selected : data.selected).filter(model => !models.length || ids.has(model))
            setDraft({ ...data, models, selected, wasEnabled: data.enabled === true, enabled: preserve ? draft.enabled : data.enabled === true })
            setGuide(false)
          } catch {
            if (ctl.signal.aborted) return
            if (action === 'status') setDraft(null)
            setError(m(action === 'status' ? 'kb.chat.error' : 'kb.sub.fail'))
          } finally { if (!ctl.signal.aborted) setBusy('') }
        }
        React.useEffect(() => {
          void request('status')
          return () => pending.current?.abort()
        }, [])
        const tick = (models, on) => setDraft(cur => {
          const ids = new Set(cur.selected)
          for (const model of models) { if (on) ids.add(model); else ids.delete(model) }
          return { ...cur, selected: [...ids] }
        })
        const check = () => request('status')
        const again = h('button', { type: 'button', className: 'kbpv-lnk', disabled: !!busy, onClick: check }, m('kb.sh.ck.again'))
        const onClose = () => { if (!writing) close() }
        return h(PvDrawer, {
          label: nom, variant: 'subscription', onClose,
          head: h('span', { className: 'kbpv-dh' }, h(LogoTile, { p: provider }), h('span', { className: 'kbpv-dt' }, nom)),
          footer: [h('button', { key: 'cancel', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', disabled: writing, onClick: onClose }, m('kb.pv.cancel')),
            h('button', { key: 'save', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-ky-sub-action': 'save', disabled: !canSave, onClick: () => request('save') }, m('kb.pv.apply'))]
        },
        worker ? way : null,
        h('div', { className: 'kbpv-fld', 'data-ky-subscription-panel': id },
          worker ? null : h('span', { className: 'kbpv-fl' }, app, id === 'agy-local' ? ' · Google' : ' · Anthropic', draft?.connected && typeof draft.plan === 'string' && draft.plan ? ' · ' + draft.plan : null),
          error ? h('div', { className: 'kbpv-ck kbpv-ck-refused', role: 'alert' }, error, !draft ? again : null) : null,
          busy === 'status' ? h('div', { className: 'kbpv-ck', role: 'status' }, m('kb.sh.st.checking')) : !draft ? null :
            h('div', { className: 'kbpv-ck' + (draft.connected ? ' kbpv-ck-ok' : ''), role: 'status' },
              !draft.installed ? m('kb.sub.missing', { app }) : draft.connected ? m('kb.sub.connected', { app }) : draft.outdated ? m('kb.cli.old', { app }) : draft.refused ? m('kb.cli.key.refused') : m(key ? 'kb.cli.key.needed' : 'kb.sub.signin', { app }), again,
              draft.connected && !key ? h('button', { type: 'button', className: 'kbpv-lnk', 'aria-expanded': guide, onClick: () => setGuide(!guide) }, m('kb.chat.reconnect')) : null),
          worker && draft && (!draft.installed || draft.outdated) ? h(CliInstall, { provider, ro, again: check }) : null,
          key && draft?.installed ? h(CliKey, { provider, ro, connected: draft.connected, again: check }) : null,
          !key && draft?.installed && !draft.outdated && (!draft.connected || guide) ? h('div', { className: 'kbpv-hint' }, m('kb.sub.login'), h('br'), h('code', null, login)) : null,
          h('p', { className: 'kbpv-hint' }, m(draft && !draft.supported ? 'kb.sub.unsupported' : worker ? (id === 'hermes-local' ? 'kb.cli.scope.text' : 'kb.cli.scope') : id === 'agy-local' ? 'kb.sub.agy' : 'kb.sub.scope', { app })),
          draft?.connected && Array.isArray(draft.quotas) ? draft.quotas.map((q, idx) => {
            if (!Number.isFinite(q?.remainingPct) || q.remainingPct < 0 || q.remainingPct > 100 || typeof q.label !== 'string') return null
            const label = q.label === 'Weekly' ? m('kb.sub.week') : q.label === '5-hour' ? m('kb.sub.hours') : q.label
            const date = q.resetAt && Number.isFinite(Date.parse(q.resetAt)) ? new Date(q.resetAt).toLocaleString(kbIsFr() ? 'fr' : 'en', { dateStyle: 'short', timeStyle: 'short' }) : ''
            return h('div', { key: idx, className: 'kbpv-ck' }, q.group ? `${q.group} · ` : null, label, ' · ', m('kb.sub.quota', { n: q.remainingPct }), date ? h('span', { className: 'kbpv-hint' }, m('kb.sub.reset', { date })) : null)
          }) : null),
        draft ? h('div', { className: 'kbpv-fld' },
          h('div', { className: 'kbpv-mhead' }, h('span', { className: 'kbpv-fl' }, m('kb.pv.models')),
            h('span', { className: 'kbpv-mact' }, h('button', { className: 'kbpv-lnk', type: 'button', disabled: !!busy, onClick: check }, m('kb.fetch.refresh')),
              draft.models.length ? h('span', { className: 'kbpv-hint' }, m('kb.sh.m.sel', { a: draft.selected.length, b: draft.models.length })) : null)),
          draft.models.length ? h(PvModelPicker, { shown: kbFetchFilter(draft.models, query), d: { q: query }, set: ({ q }) => setQuery(q), tick, pickNow: Object.fromEntries(draft.selected.map(key => [key, true])), ro: locked || !ready }) : h('p', { className: 'kbpv-hint' }, m('kb.sub.empty')),
          ready && draft.enabled && !draft.selected.length ? h('p', { className: 'kbpv-hint', role: 'status' }, m('kb.sub.pick')) : null) : null,
        worker && draft?.installed ? h(CliTasks, { provider, ro }) : null,
        draft ? h('div', { className: 'kbpv-zone' },
          h('div', { className: 'kbpv-z' }, h('div', null, h('b', null, m('kb.pv.zone.off')), h('span', null, m('kb.sub.off', { app }))),
            h('button', { type: 'button', role: 'switch', 'aria-label': m('kb.pv.zone.off'), 'aria-checked': draft.enabled, className: 'kbpv-sw' + (draft.enabled ? ' on' : ''), disabled: locked || (!ready && !draft.enabled), onClick: () => setDraft({ ...draft, enabled: !draft.enabled }) }, h('span', { className: 'kbpv-sw-k' }))),
          h('div', { className: 'kbpv-z' }, h('div', null, h('b', null, m('kb.pv.zone.del')), h('span', null, m('kb.sub.remove', { app }))),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline kbpv-danger', 'data-ky-sub-action': 'delete', style: { flex: 'none', whiteSpace: 'nowrap' }, disabled: locked, onClick: () => request('delete') }, m('kb.pv.menu.delete')))) : null)
      }

      /** The switch of a card. The card itself is not a button (a button holds no button): a press outside its buttons opens it (`kbPvCardOpen`). */
      const CardSwitch = ({ on, name, kbm, busy, locked, why, onClick }) => h('button', {
        type: 'button', role: 'switch', 'aria-checked': on === true, 'aria-busy': busy === true, className: 'kbpv-sw' + (on === true ? ' on' : ''), 'data-kbm': kbm,
        'aria-label': m('kb.pv.sw.aria', { slug: name }), title: why || m(on === true ? 'kb.prov.off.disable' : 'kb.prov.off.enable', { slug: name }), disabled: busy === true || locked === true,
        onClick: (ev) => { ev.stopPropagation(); onClick() },
      }, h('span', { className: 'kbpv-sw-k' }))
      const kbPvCardOpen = (open) => (ev) => { if (ev.target.closest('button') === null) open() }

      // The cloud plugin owns the route and its credentials. Never open the generic key editor for it.
      const gpuRequest = async (action, body, signal) => {
        const res = await window.fetch('/kybernos-cloud/gpu/provider' + (action === 'summary' ? '?summary=1' : ''), {
          credentials: 'same-origin', cache: 'no-store', signal, method: body ? 'POST' : 'GET',
          headers: { accept: 'application/json', 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
        })
        const data = await res.json()
        if (!res.ok || data?.ok !== true || typeof data.connected !== 'boolean') throw new Error('gpu_unavailable')
        if (action !== 'summary' && data.connected && (!Array.isArray(data.models) || !Array.isArray(data.selected) || !data.scope)) throw new Error('gpu_catalog')
        return data
      }
      const gpuIcon = (d = 'M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3') => h('svg', { viewBox: '0 0 24 24', width: 21, height: 21, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }, h('path', { d }))
      const GpuOffer = () => h(React.Fragment, null,
        h('div', { className: 'kbgpu-art' },
          h('strong', null, m('kb.gpu.title'), h('br'), m('kb.gpu.control')),
          h('p', null, m('kb.gpu.lead')),
          h('div', { className: 'kbgpu-stack', 'aria-hidden': true }, [0, 1, 2, 3].map((n) => h('i', { key: n, style: { bottom: n * 13 + '%' } }, n === 3 ? h('b', null, 'K') : null)))),
        [['private', 'M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z M8 12l3 3 5-6'], ['open', 'M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2M11 4v4m-5 2v4m8 2v4'], ['access', 'M7 7l-5 5 5 5M17 7l5 5-5 5M14 4l-4 16']].map(([key, path]) =>
          h('div', { key, className: 'kbgpu-benefit' }, h('span', null, gpuIcon(path)), h('div', null, h('b', null, m('kb.gpu.' + key)), h('p', { className: 'kbpv-desc' }, m('kb.gpu.' + key + '.desc'))))))

      const GpuProvider = ({ ro }) => {
        const [view, setView] = React.useState('closed')
        const [summary, setSummary] = React.useState(null)
        const [draft, setDraft] = React.useState(null)
        const [query, setQuery] = React.useState('')
        const [busy, setBusy] = React.useState('')
        const [error, setError] = React.useState('')
        const [flipping, setFlipping] = React.useState('')
        const pending = React.useRef(null)
        const close = () => {
          if (busy === 'save') return
          pending.current?.abort(); setView('closed'); setDraft(null); setBusy(''); setError(''); setQuery('')
        }
        const request = async (action) => {
          pending.current?.abort()
          const ctl = new AbortController()
          pending.current = ctl
          const save = action === 'save'
          if (action !== 'summary') { setBusy(action); setError('') }
          try {
            const result = await gpuRequest(action, save ? { scope: draft.scope, enabled: draft.enabled, selected: draft.selected } : null, ctl.signal)
            if (ctl.signal.aborted) return
            if (save && (!result.connected || result.scope !== draft.scope)) throw new Error('gpu_scope')
            setSummary(result)
            if (action === 'summary') return
            if (save) { setView('closed'); setDraft(null); setQuery(''); kbMRefresh(); return }
            // Refresh only the available choices. Never carry pending edits to a different workspace.
            if (draft?.connected && result.connected && draft.scope === result.scope && !error) {
              const ids = new Set(result.models.map((row) => row.id))
              setDraft({ ...result, enabled: draft.enabled, selected: draft.selected.filter((id) => ids.has(id)) })
            } else setDraft(result)
            setQuery('')
          } catch (e) {
            if (ctl.signal.aborted || action === 'summary') return
            if (!save) setDraft(null)
            setError(m(save ? 'kb.gpu.saveError' : 'kb.gpu.failed'))
          } finally { if (!ctl.signal.aborted && action !== 'summary') setBusy('') }
        }
        React.useEffect(() => {
          if (KBM.live === true) void request('summary')
          return () => pending.current?.abort()
        }, [])
        const form = () => { setView('account'); void request('load') }
        const login = () => { close(); window.dispatchEvent(new CustomEvent('kybernos-cloud:open')) }
        const manage = () => {
          if (window.dispatchEvent(new CustomEvent('kybernos-cloud:account', { cancelable: true, detail: { section: 'computers' } }))) login()
        }
        const configured = summary?.connected && summary.configured
        const disabled = ro || !!busy
        const offer = view === 'offer'
        const account = view === 'account'
        const ready = draft?.connected === true
        const models = ready ? draft.models : []
        const selected = ready ? draft.selected : []
        const shown = models.filter((r) => (r.id + ' ' + r.name).toLowerCase().includes(query.trim().toLowerCase()))
        const change = (ids, on) => {
          const next = new Set(selected)
          for (const id of ids) { if (on) next.add(id); else next.delete(id) }
          setDraft({ ...draft, selected: Array.from(next) })
        }
        const button = (key, fn, cls = 'kbpv-lnk', locked = false) => h('button', { type: 'button', key, className: cls, 'data-kbm': key, onClick: fn, disabled: locked || !!busy }, m(key))
        const primary = 'kbm-btn kbm-btn-md kbm-btn-primary'
        const ghost = 'kbm-btn kbm-btn-sm kbm-btn-ghost'
        const empty = ready && draft.enabled && !selected.length
        const openCard = configured ? form : () => setView('offer')
        // The switch writes at once, with the models already chosen (all of them when none is); where there is nothing to switch on it opens the offer.
        const flip = async () => {
          if (!configured) { setView('offer'); return }
          setFlipping('busy')
          try {
            const now = await gpuRequest('load')
            const on = summary.enabled !== true
            const selected = on && !now.selected.length ? now.models.map((x) => x.id) : now.selected
            if (on && !selected.length) { setFlipping(''); form(); return }
            setSummary(await gpuRequest('save', { scope: now.scope, enabled: on, selected })); setFlipping(''); kbMRefresh()
          } catch (e) { setFlipping('ko') }
        }
        const card = h('div', { className: 'kbpv-card kbgpu-card', 'data-kbm': 'gpu-card', onClick: kbPvCardOpen(openCard) },
          h('span', { className: 'kbpv-logo' }, gpuIcon()),
          h('span', { className: 'kbpv-cbody' }, h('span', { className: 'kbpv-nm' }, h('button', { type: 'button', className: 'kbpv-link', 'data-kbm': 'gpu-open', onClick: openCard }, 'Kybernos GPU')),
            h('span', { className: 'kbpv-meta', role: flipping === 'ko' ? 'alert' : undefined }, h('span', { className: 'kbpv-one' }, m(flipping === 'ko' ? 'kb.gpu.saveError' : configured ? (summary.enabled ? 'kb.hero.connected' : 'kb.prov.off.badge') : 'kb.gpu.subtitle')))),
          h('div', { className: 'kbpv-right' }, h(CardSwitch, { on: configured === true && summary.enabled === true, name: 'Kybernos GPU', kbm: 'gpu-switch', busy: flipping === 'busy', locked: ro, onClick: () => { void flip() } })))
        if (view === 'closed') return card
        const catalog = ready ? h(React.Fragment, null,
          h('div', { className: 'kbpv-desc', role: 'status' }, m('kb.hero.connected'), ' · ', m('kb.gpu.text')),
          h('div', { className: 'kbpv-fld' },
            h('div', { className: 'kbgpu-line' }, h('b', null, m('kb.pv.models')), button('kb.fetch.refresh', form), models.length ? button('kb.fetch.restore', () => { setQuery(''); change(models.map((r) => r.id), true) }, 'kbpv-lnk', ro) : null, h('span', null, m('kb.sh.m.sel', { a: selected.length, b: models.length }))),
            models.length ? h('div', { className: 'kbpv-fetch-bar' }, h('input', { type: 'search', className: 'kbm-in-input kbpv-in', placeholder: m('kb.fetch.search'), 'aria-label': m('kb.fetch.search'), value: query, onChange: (ev) => setQuery(ev.target.value) }),
              button('kb.sh.m.all', () => change(shown.map((x) => x.id), true), ghost, ro || !shown.length), button('kb.sh.m.none', () => change(shown.map((x) => x.id), false), ghost, ro || !shown.length)) : null,
            !shown.length ? h('p', { className: 'kbpv-desc' }, m(models.length ? 'kb.fetch.nomatch' : 'kb.gpu.empty')) : h('ul', { className: 'kbpv-sm-list' }, shown.map((r) => h('li', { key: r.id }, h('label', { className: 'kbpv-sm' },
              h('input', { type: 'checkbox', className: 'kbpv-cbx', checked: selected.includes(r.id), disabled, onChange: (ev) => change([r.id], ev.target.checked) }),
              h('span', { className: 'kbpv-sm-id', title: r.id }, r.id.split('@')[0]), h('span', { className: 'kbpv-sm-nm', title: r.name }, r.name), h('span', { className: 'kbpv-sm-meta' }, kbFetchSize(r.contextWindow)))))),
            empty && models.length ? h('p', { className: 'kbpv-err' }, m('kb.gpu.pick')) : null),
          h('div', { className: 'kbpv-zone' }, h('div', { className: 'kbpv-z' }, h('div', null, h('b', null, m('kb.gpu.enable')), h('span', null, m('kb.gpu.enable.desc'))),
            h('button', { type: 'button', role: 'switch', 'aria-label': m('kb.gpu.enable'), 'aria-checked': draft.enabled, className: 'kbpv-sw' + (draft.enabled ? ' on' : ''), disabled, onClick: () => setDraft({ ...draft, enabled: !draft.enabled }) }, h('span', { className: 'kbpv-sw-k' }))))) : null
        return h(React.Fragment, null, card, h(PvDrawer, {
          variant: offer ? 'gpu-offer' : 'gpu-form', label: 'Kybernos GPU', onClose: close,
          head: h('div', { className: 'kbpv-dh' }, gpuIcon(), h('b', null, 'Kybernos GPU')),
          footer: offer ? [button('kb.gpu.manage', manage), button('kb.gpu.connect', form, primary)] : [button('kb.gpu.discover', () => setView('offer')), button('kb.pv.cancel', close, 'kbm-btn kbm-btn-md kbm-btn-outline'), button('kb.pv.apply', () => request('save'), primary, ro || !account || !ready || empty || !!error)],
        }, offer ? h(GpuOffer) : h(React.Fragment, null,
          h('div', { className: 'kbpv-tabs', role: 'group', 'aria-label': 'Kybernos GPU' }, [['account', 'kb.gpu.account'], ['api', 'kb.fk.keylabel']].map(([id, key]) => h('button', { type: 'button', key: id, className: 'kbpv-tab' + (id === view ? ' kbpv-tab-on' : ''), 'aria-pressed': id === view, disabled: !!busy, onClick: () => setView(id) }, m(key)))),
          !account ? h('p', { className: 'kbpv-desc' }, m('kb.gpu.noKey')) : h(React.Fragment, null,
            busy ? h('p', { className: 'kbpv-desc', role: 'status' }, busy === 'save' ? '…' : m('kb.fetch.refresh.busy')) : null,
            error ? h('div', { className: 'kbpv-fail', role: 'alert' }, error, ' ', button('kb.fetch.refresh', form)) : null,
            ready ? catalog : !busy ? h(React.Fragment, null, h('p', { className: 'kbpv-desc' }, m('kb.gpu.access.desc')), button('kb.gpu.login', login, primary, ro)) : null,
            button('kb.gpu.manage', manage), ro ? h('p', { className: 'kbpv-desc' }, m('kb.models.readonly')) : null))))
      }

      /** Read the full models.dev catalogue from the host once (logos, names); `done` redraws the caller. Returns the effect's cleanup. */
      // The catalogue can be empty for a few seconds after DSH starts (the host is still reading models.dev): a list drawn then would keep its
      // initials for good, so an empty or failed read is tried again, five times at most, a little later each time.
      // Every list waiting for it is redrawn when it arrives, not only the one that started the read (the Providers tab starts it, the
      // person moves to « Free models » before it lands: that tab must get its logos too).
      const KB_CAT_WAIT = new Set()
      const kbCatLoad = (done) => {
        if (KBM.live !== true) return undefined
        KB_CAT_WAIT.add(done)
        const cleanup = () => { KB_CAT_WAIT.delete(done) }
        if (KB_CAT_CHARGE === true) return cleanup
        KB_CAT_CHARGE = true
        const essai = (n) => {
          const encore = () => { if (n < 5 && KB_CAT_WAIT.size > 0) setTimeout(() => essai(n + 1), 1500 * (n + 1)); else KB_CAT_CHARGE = false }
          fetch('/kybernos-models/providers', { headers: { accept: 'application/json' } })
            .then((r) => (r.status === 200 ? r.json() : null))
            .then((b) => {
              if (b !== null && Array.isArray(b.providers) && b.providers.length > 0) {
                KB_CATALOGUE = kbCatalogueFusion(b.providers)
                for (const f of Array.from(KB_CAT_WAIT)) { try { f() } catch (e) { /* a list that went away */ } }
              } else encore()
            })
            .catch(encore)
        }
        essai(0)
        return cleanup
      }
      /** « Free with your own key »: a provider of KB_FREE_KEYS that has no working key yet, drawn as a card of the providers grid like
       *  the others (logo, name, Free tag, « No key yet », Add). The card, or Add, opens the same panel on the right as every provider
       *  (PvDrawer): the free tier and where the key is made, the key, then « Add <name> » finds the free models and tries them; nothing
       *  is written before that. Once connected it becomes the provider's ordinary card and the result is said in the list's note
       *  (props.onDone). The same panel comes back from the ordinary card's menu to change the key (props.open). Mock-up v11. */
      const FreeKeyCard = (props) => {
        const e = props.e
        const [cur, setCur] = React.useState({ open: props.open === true })
        const put = (v) => setCur((o) => ({ ...o, ...v }))
        const ro = KBM.writable !== true
        const can = !ro && cur.busy !== true && String(cur.key || '').trim() !== ''
        const go = async () => {
          if (!can) return
          put({ busy: true, err: null })
          try {
            const out = await kbFreeConnect(e, cur.key)
            put({ busy: false, key: '', open: false })
            if (typeof props.onDone === 'function') props.onDone(m('kb.fk.done', { n: String(out.n) }) + ' ' + m('kb.fk.proof.' + out.proof, { model: out.model }), out.proof)
          } catch (err) { put({ busy: false, err: String(err && err.message ? err.message : err) }) }
        }
        const close = () => { put({ open: false, err: null, key: '' }); if (typeof props.onClose === 'function') props.onClose() }
        const open = () => { if (!ro) put({ open: true }) }
        return h(React.Fragment, null,
          h('div', { className: 'kbpv-card kbfk-card' + (cur.open === true ? ' kbpv-picked' : ''), 'data-kbm': 'fk-card', 'data-prov': e.id, onClick: (ev) => { if (ev.target.closest('button') === null) open() } },
            h('span', { className: 'kbpv-logo', 'data-kbm': 'fk-logo' }, h(LogoProv, { route: e.id, taille: 30 })),
            h('div', { className: 'kbpv-cbody' },
              h('span', { className: 'kbpv-nm' }, h('span', { className: 'kbpv-link kbpv-static' }, e.nom)),
              h('span', { className: 'kbpv-meta' },
                h('span', { className: 'kbpv-tag kbfk-free', title: m('kb.fk.lead') }, m('kb.tier.free')),
                h('span', { className: 'kbfk-nokey' }, m('kb.fk.nokey')))),
            h('div', { className: 'kbpv-right' },
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kbm': 'fk-add', disabled: ro, title: ro ? m('kb.models.readonly') : undefined, onClick: open }, m('kb.fk.add')))),
          cur.open === true ? h(PvDrawer, {
            label: e.nom, onClose: close,
            head: h('span', { className: 'kbpv-dh' }, h('span', { className: 'kbpv-logo' }, h(LogoProv, { route: e.id, taille: 20 })), h('span', { className: 'kbpv-dt' }, e.nom), h('span', { className: 'kbpv-tag kbfk-free' }, m('kb.tier.free'))),
            footer: [h('button', { key: 'c', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kbm': 'fk-cancel', onClick: close }, m('kb.pv.cancel')),
              h('button', { key: 'a', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kbm': 'fk-go', disabled: !can, onClick: go }, cur.busy === true ? m('kb.fk.busy') : m('kb.fk.addname', { nom: e.nom }))],
          },
            h('div', { className: 'kbfk-box', 'data-kbm': 'fk-box' },
              h('b', null, m('kb.fk.tier')),
              h('span', { className: 'kbfk-quota', 'data-kbm': 'fk-quota' }, m('kb.fk.' + e.id + '.quota')),
              h('ol', { className: 'kbfk-steps' },
                h('li', null, h('a', { href: e.cle, target: '_blank', rel: 'noreferrer', 'data-kbm': 'fk-make' }, m('kb.fk.step1', { nom: e.nom }), ' ↗')),
                h('li', null, m('kb.fk.step2b'))),
              h('p', { className: 'kbfk-note', 'data-kbm': 'fk-note' }, m('kb.fk.' + e.id + '.note'))),
            h('div', { className: 'kbpv-fld' },
              h('label', { className: 'kbpv-fl', htmlFor: 'fk-key-' + e.id }, m('kb.fk.keylabel')),
              h('input', { id: 'fk-key-' + e.id, type: 'password', className: 'kbm-in-input kbpv-in', 'data-kbm': 'fk-key', autoComplete: 'off', spellCheck: false, value: cur.key || '', autoFocus: true,
                placeholder: m('kb.fk.key.ph2', { nom: e.nom }), 'aria-label': m('kb.fk.key.aria', { nom: e.nom }), disabled: ro || cur.busy === true,
                onChange: (ev) => put({ key: ev.target.value, err: null }), onKeyDown: (ev) => { if (ev.key === 'Enter') go() } }),
              h('span', { className: 'kbpv-hint' }, m('kb.prov.add.cle.note'))),
            cur.err ? h('p', { className: 'kbfk-err', role: 'alert', 'data-kbm': 'fk-err' }, cur.err) : null,
            h('div', { className: 'kbfk-wait', 'data-kbm': 'fk-wait' }, Ic('key', 16), h('span', null, m('kb.fk.step3b')))) : null)
      }
      const ProviderList = (props) => {
        // The All / Premium / Free / Local filter of the Providers tab (kbPvTier); « all » shows every card.
        const tier = props !== null && props !== undefined && typeof props.tier === 'string' ? props.tier : 'all'
        const [, forcer] = React.useReducer((x) => x + 1, 0)
        const [ui, setUi] = React.useState({ drawer: null, dlg: null, menu: null, busy: false, err: null, note: null, typed: '', waitOpen: false })
        const [dr, setDr] = React.useState(null)
        const patch = (o) => setUi((u) => ({ ...u, ...o }))
        const setD = (o) => setDr((d) => ({ ...d, ...(typeof o === 'function' ? o(d) : o) }))
        // Escape closes the confirmation (disable / delete) and nothing else, so the drawer behind it stays: window capture runs
        // before the drawer's own document capture.
        const confirming = ui.dlg !== null
        React.useEffect(() => {
          if (confirming !== true) return undefined
          const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); setUi((u) => ({ ...u, dlg: null, typed: '' })) } }
          window.addEventListener('keydown', key, true)
          return () => window.removeEventListener('keydown', key, true)
        }, [confirming])
        React.useEffect(() => kbCatLoad(forcer), [KBM.live])
        React.useEffect(() => {
          const close = () => { setUi((u) => (u.menu !== null ? { ...u, menu: null } : u)) }
          document.addEventListener('click', close)
          return () => document.removeEventListener('click', close)
        }, [])
        // The models.dev list closes when you press anywhere else, and that press still does its job
        // (a full-screen backdrop would swallow it: the first click on a tab only closed the list).
        const listOpen = dr !== null && dr.liste === true
        React.useEffect(() => {
          if (listOpen !== true) return undefined
          const away = (ev) => {
            const t = ev.target
            if (t !== null && t !== undefined && typeof t.closest === 'function' && t.closest('.kbpv-cb') !== null) return
            setDr((d) => (d !== null && d.liste === true ? { ...d, liste: false } : d))
          }
          document.addEventListener('mousedown', away)
          return () => document.removeEventListener('mousedown', away)
        }, [listOpen])
        // The companion routes (a provider's custom models) are not providers of their own: the grid draws the provider, whose count includes them.
        const knownRoutes = KBM.routes.concat(KBM.parked.map((x) => x.slug))
        const routes = kbProvRoutes().filter((route) => route !== 'kybernos-gpu' && !subscriptionFor(route) && !/-kbkey[2-9][0-9]*$/.test(route))
        const parkedShown = kbMParkedShown(KBM.parked, routes).filter((x) => x.slug !== 'kybernos-gpu' && !subscriptionFor(x.slug) && kbCompanionOf(x.slug, knownRoutes) === null)
        const taken = routes.concat(parkedShown.map((p) => p.slug))
        const ro = KBM.writable !== true
        const countOf = (route) => KBM.models.filter((mo) => kbProvOf(mo.route) === route).length
        const keyOf = (route) => {
          if (route === chatRoute) return 'none'
          const entry = catDe(route)
          return kbPvKeyState(kbMOBJ(KBM.userProviders)[route], entry !== null ? entry.env : null, KBM.keys)
        }
        const closeAll = () => { setDr(null); setUi((u) => ({ ...u, drawer: null, dlg: null, menu: null, busy: false, err: null, typed: '' })) }
        const cliOn = p => (KBM.local ?? []).includes(p.id)
        const apiOn = p => p.api !== undefined && routes.includes(p.api) && keyOf(p.api) !== 'missing' && countOf(p.api) > 0
        // The API way of a Worker is its provider's ordinary sheet (or the « Add » form, filled in), under the same two tabs.
        const openApi = p => {
          const base = { worker: p, id: p.api }
          let mode = 'add'
          if (routes.includes(p.api)) { mode = 'edit'; setDr(pvEditDraft(p.api)) }
          else if (parkedShown.some(x => x.slug === p.api)) { mode = 'parked'; setDr(null) }
          else setDr({ ...pvAddDraft(), prov: p.api, id: p.api, url: catDe(p.api)?.url ?? '', liste: false })
          patch({ drawer: { ...base, mode }, menu: null, err: null, note: null })
        }
        const openSubscription = (p, way) => {
          if (p.api !== undefined && (way === 'api' || (way === undefined && !cliOn(p) && apiOn(p)))) return openApi(p)
          setDr(null)
          patch({ drawer: { mode: 'subscription', provider: p }, menu: null, err: null, note: null })
        }
        const renderWay = (p, way) => {
          const tab = (id, text, on, off) => h('button', { type: 'button', role: 'radio', 'aria-checked': way === id, disabled: off, className: 'kbmp-seg-btn' + (way === id ? ' on' : ''), 'data-ky-way': id, onClick: () => { if (way !== id) openSubscription(p, id) } },
            h('i', { className: 'kbpv-kd' + (on ? ' kbpv-kd-ok' : ''), role: 'img', 'aria-label': m(on ? 'kb.way.on' : 'kb.way.off') }), text)
          return h('div', { className: 'kbpv-fld', key: 'way' }, h('span', { className: 'kbpv-fl' }, m('kb.way.title')),
            h('div', { className: 'kbmp-seg kbpv-way', role: 'radiogroup', 'aria-label': m('kb.way.title') }, tab('cli', p.app, cliOn(p), false), tab('api', p.apiName ?? 'API', apiOn(p), p.api === undefined)),
            h('p', { className: 'kbpv-hint' }, m(way === 'api' ? 'kb.way.api' : 'kb.way.cli', { app: p.app, api: p.apiName }), p.api === undefined ? ' ' + m('kb.way.noapi', { app: p.app }) : null))
        }
        // `addModel` puts the cursor in the custom-model field of the sheet.
        const openEdit = (route, addModel) => {
          const d = pvEditDraft(route)
          if (route === chatRoute) d.custom = false
          if (addModel === true) d.focusAdd = true
          setDr(d); patch({ drawer: { mode: 'edit', id: route }, menu: null, err: null, note: null })
        }
        const openAdd = (presetId) => { const d = pvAddDraft(); if (typeof presetId === 'string' && presetId !== '') { const p = catDe(presetId); if (p !== null) Object.assign(d, { prov: p.id, id: p.id, url: typeof p.url === 'string' ? p.url : '', adv: true, liste: false }) } setDr(d); patch({ drawer: { mode: 'add' }, menu: null, err: null, note: null }) }
        const dsCards = kbDsCardsOf(KBM.ds, KBM.dsDir, KBM.baseRows)
        // DeepSeek (the two adapters outside llm-pi-ai): the draft holds the catalog rows as full records.
        const openDs = (ns) => {
          const v = KBM.ds[ns]
          if (v === undefined) return
          const overridden = Array.isArray(v.user.models)
          setDr({ ds: true, ns, key: '', voir: false, adv: ns === 'llm-deepseek' ? false : true, url: ns === 'llm-deepseek' ? (typeof v.user.baseURL === 'string' ? v.user.baseURL : '') : undefined, rows: kbDsRows(v.value.models), buf: {}, overridden, touched: false, restoreModels: false })
          patch({ drawer: { mode: 'ds', id: ns }, menu: null, err: null, note: null })
        }
        const doDsSave = async (ns) => {
          const out = await run(() => kbDsSave(ns, dr), 'kb.pv.save.err', ns)
          if (out === undefined) return
          setDr(null); patch({ drawer: null, busy: false, note: m(out.keyOk === false ? 'kb.pv.saved.key.ko' : 'kb.pv.saved') })
        }
        // The health chip asks for a provider's Edit panel ("Fix key"): done once the list is on screen. A provider that
        // cannot be edited here (read-only page, managed route, unknown route) shows its models instead.
        React.useEffect(() => {
          if (UI.edit === null) return undefined
          const route = UI.edit
          UI.edit = null
          if (KBM.routes.indexOf(route) >= 0 && KBM.writable === true && kbMParkBlock(route, KBM.userProviders, KBM.baseProviders) !== 'managed') openEdit(route, false)
          else { UI.prov = route; UI.tab = 'models'; kbmNotify() }
          return undefined
        })
        const run = async (fn, errKey, slug) => {
          patch({ busy: true, err: null })
          try { const out = await fn(); return out }
          catch (e) {
            patch({ busy: false, err: m(errKey, { slug: slug || '', raison: String(e && e.message ? e.message : e) }) })
            return undefined
          }
        }
        const doSave = async (route) => {
          const out = await run(() => dr.newSubscription ? kbPvCreate({ ...dr, id: route, tab: 'catalog', prov: route, models: kbSheetModels(dr) }) : kbPvSaveSmart(route, { ...dr, models: kbSheetModels(dr) }), 'kb.pv.save.err', route)
          if (out === undefined) return
          const said = out.custom !== null && out.custom !== undefined ? m('kb.pv.saved.custom', { n: out.customN, slug: route }) + (out.custom.guessed > 0 ? m('kb.pv.saved.custom.guess') : '') : m(out.keyOk === false ? 'kb.pv.saved.key.ko' : 'kb.pv.saved')
          setDr(null); patch({ drawer: null, busy: false, note: said })
        }
        const doCreate = async () => {
          const d = { ...dr }
          if (d.tab === 'catalog') { const p = catDe(d.prov); d.name = p !== null ? p.nom : d.id }
          const out = await run(() => d.id === TOKEN_PASS && d.tab === 'catalog' && d.prov === TOKEN_PASS && d.key.trim() !== ''
            ? kbsOps.key(d.id, d.key).then(() => ({ slug: d.id, keyOk: true })) : kbPvCreate(d), 'kb.pv.add.err', d.id)
          if (out === undefined) return
          setDr(null); uiSet('prov', out.slug)
          patch({ drawer: null, busy: false, waitOpen: true, note: m(out.keyOk === false ? 'kb.prov.add.fait.cleko' : (out.keyOk === true ? 'kb.prov.add.fait.cleok' : 'kb.prov.add.fait'), { slug: out.slug }) })
        }
        const doDisable = async (route) => {
          patch({ dlg: null })
          const out = await run(() => kbMDisable(route).then(() => true), 'kb.prov.off.err', route)
          if (out === true) patch({ busy: false, drawer: null })
        }
        const doEnable = async (slug) => {
          const out = await run(() => kbMEnable(slug).then(() => true), 'kb.prov.on.err', slug)
          if (out === true) patch({ busy: false })
        }
        // A built-in provider is a plugin row of the host, not a settings profile: kbBaseSet switches the row and rereads both halves.
        const dsNameOf = (provider) => { const c = dsCards.filter((x) => x.provider === provider)[0]; return c !== undefined ? c.name : provider }
        const doBaseSet = async (provider, enabled) => {
          patch({ dlg: null })
          const out = await run(() => kbBaseSet(provider, enabled).then(() => true), enabled === true ? 'kb.prov.on.err' : 'kb.prov.off.err', dsNameOf(provider))
          if (out === true) patch({ busy: false })
        }
        const doDelete = async (route) => {
          patch({ dlg: null })
          const out = await run(() => kbPvDelete(route).then(() => true), 'kb.pv.del.err', route)
          if (out === true) { setDr(null); patch({ busy: false, drawer: null, typed: '' }) }
        }

        // ── one card ──
        // `base` marks a built-in provider: its switch drives the host's plugin row instead of the parked-provider store.
        const renderSwitch = ({ route, on, locked, why, base, name }) => h('button', {
          type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', className: 'kbpv-sw' + (on ? ' on' : ''), 'data-kbm': 'prov-switch',
          // A switch is named by what it controls, its state is announced by aria-checked; the action (or why it is locked) is the tooltip.
          disabled: locked === true || ui.busy === true, title: why, 'aria-label': m('kb.pv.sw.aria', { slug: route }),
          onClick: (ev) => {
            ev.stopPropagation()
            if (base === true) { if (on) patch({ dlg: { type: 'off', id: route, base: true, name: name || null } }); else doBaseSet(route, true); return }
            if (on) patch({ dlg: { type: 'off', id: route } })
            else doEnable(route)
          },
        }, h('span', { className: 'kbpv-sw-k' }))
        const renderCard = ({ route, off }) => {
          const label = off === true ? route : pvLabel(route)
          const pk = KBM.parked.find((p) => p.slug === route)
          const count = off === true ? (pk !== undefined ? pk.models.length : 0) : countOf(route)
          const custom = pvIsCustom(route)
          const bloc = off === true ? null : kbMParkBlock(route, KBM.userProviders, KBM.baseProviders)
          const ks = off === true ? 'none' : keyOf(route)
          const editable = off !== true && ro !== true && bloc !== 'managed'
          const free = FREE_LINKS[route] !== undefined && off !== true
          const hostOff = KBM.parkHost !== true
          const swWhy = off === true ? m('kb.prov.off.enable', { slug: route }) : (bloc === 'managed' ? m('kb.prov.off.managed') : (bloc === 'profile' ? m('kb.prov.off.locked') : m('kb.prov.off.disable', { slug: route })))
          // A route with no model serves nothing: say what to do next instead of leaving a silent card (A3-32). A short tag in place of the others, the sentence and the
          // configuration error in its tooltip: written under the line it made this card taller than its neighbours (owner, 2026-12-25).
          const fault = off !== true && kbPvIsObj(KBM.dir[route]) && KBM.dir[route].error !== '' ? KBM.dir[route].error : ''
          const next = count === 0 && off !== true && bloc === null && ro !== true
          return h('div', { key: (off === true ? 'off-' : '') + route, className: 'kbpv-card' + (off === true ? ' kbpv-off' : ''), 'data-kbm': off === true ? 'prov-card-off' : 'prov-card', 'data-prov': route },
            h('span', { className: 'kbpv-logo' }, h(LogoProv, { route, taille: 30 })),
            h('div', { className: 'kbpv-cbody' },
              h('span', { className: 'kbpv-nm' },
                // A click opens the provider's sheet (key, models). A provider that cannot be edited here (switched off, managed, read-only page) shows its models instead.
                h('button', { type: 'button', className: 'kbpv-link', 'data-kbm': 'prov-voir', title: label, 'aria-label': m('kb.pv.edit', { slug: label }), onClick: () => { if (editable) openEdit(route, false); else { uiSet('prov', route); uiSet('tab', 'models') } } }, label),
                ks === 'none' ? null : h('i', { className: 'kbpv-kd kbpv-kd-' + ks, title: m(ks === 'ok' ? 'kb.pv.key.ok' : (ks === 'missing' ? 'kb.pv.key.missing' : 'kb.pv.key.unknown')) })),
              h('span', { className: 'kbpv-meta', 'data-kbm': 'prov-name' }, next
                ? h('button', { type: 'button', className: 'kbpv-tag kbpv-tag-warn kbpv-next', 'data-kbm': 'prov-next', title: m(ks === 'missing' ? 'kb.pv.empty.nokey' : 'kb.pv.empty.fetch') + (fault !== '' ? '\n' + fault : ''), onClick: () => openEdit(route, false) }, m(ks === 'missing' ? 'kb.pv.empty.nokey.short' : 'kb.pv.empty.fetch.short'))
                : [custom ? h('span', { key: 'custom', className: 'kbpv-tag' }, m('kb.pv.custom')) : null,
                  free !== true && kbPvTier(route, null) === 'free' ? h('span', { key: 'tier', className: 'kbpv-tag kbfk-free', title: m('kb.fk.lead'), 'data-kbm': 'prov-free' }, m('kb.tier.free')) : null,
                  off === true ? h('span', { key: 'off', className: 'kbpv-tag', 'data-kbm': 'prov-off-badge' }, m('kb.prov.off.badge')) : null,
                  free ? h(BadgeFree, { key: 'free', slug: route, petit: true }) : null,
                  fault !== '' ? h('span', { key: 'fault', className: 'kbpv-tag kbpv-tag-warn', title: fault, 'data-kbm': 'prov-diag' }, m('kb.pv.diag')) : null,
                  h(CardIcon, { key: 'count', icon: 'cube', n: count, tip: String(count) + ' ' + m(count === 1 ? 'kb.models.prov.model1' : 'kb.models.prov.modelN'), kbm: 'prov-count' }),
                  ks === 'none' ? null : h(CardIcon, { key: 'keys', icon: 'key', n: 1, tip: m('kb.pv.ico.key1', { n: 1 }), kbm: 'prov-keys' })])),
            h('div', { className: 'kbpv-right' },
              h('div', { className: 'kbpv-acts' },
                off === true ? null : h('button', { type: 'button', className: 'kbpv-ib', 'data-kbm': 'prov-more', 'aria-haspopup': 'menu', 'aria-expanded': ui.menu === route ? 'true' : 'false', title: m('kb.pv.more', { slug: route }), 'aria-label': m('kb.pv.more', { slug: route }), onClick: (ev) => { ev.stopPropagation(); patch({ menu: ui.menu === route ? null : route }) } }, Ic('more', 15)),
                renderSwitch({ route, on: off !== true, locked: ro || hostOff || (off !== true && bloc !== null), why: ro ? m('kb.models.readonly') : (hostOff ? m('kb.pv.hostnote') : swWhy) }))),
            ui.menu === route ? h('div', { className: 'kbpv-menu', role: 'menu', 'data-kbm': 'prov-menu', onClick: (ev) => ev.stopPropagation() },
              h('button', { type: 'button', role: 'menuitem', disabled: ro || bloc !== null, 'data-kbm': 'prov-add-model', onClick: () => openEdit(route, true) }, Ic('plus', 14), m('kb.pv.menu.add')),
              KB_FREE_KEYS.some((e) => e.id === route) ? h('button', { type: 'button', role: 'menuitem', disabled: ro, 'data-kbm': 'fk-again', onClick: () => { patch({ menu: null }); UI.fkOpen = route; kbmNotify() } }, Ic('key', 14), m('kb.fk.again')) : null,
              h('hr', null),
              h('button', { type: 'button', role: 'menuitem', className: 'kbpv-danger', disabled: ro || bloc !== null, 'data-kbm': 'prov-delete', onClick: () => patch({ dlg: { type: 'del', id: route }, menu: null, typed: '' }) }, Ic('trash', 14), m('kb.pv.menu.delete'))) : null)
        }

        // ── the custom models of a provider (its companion routes), under its own list of models ──
        const renderCustomModels = (route) => {
          const items = []
          for (const slug of kbCompanionsOf(route, KBM.routes)) {
            const prof = kbMOBJ(KBM.userProviders)[slug]
            const proto = kbPvIsObj(prof) && typeof prof.api === 'string' ? prof.api : ''
            const known = PV_PROTOS.filter((x) => x[0] === proto)[0]
            for (const mo of (kbPvIsObj(prof) && Array.isArray(prof.models) ? prof.models : [])) if (kbPvIsObj(mo) && typeof mo.id === 'string') items.push({ id: mo.id, name: typeof mo.name === 'string' ? mo.name : '', proto: known !== undefined ? m(known[1]) : proto })
          }
          if (items.length === 0) return null
          return h('div', { className: 'kbpv-fld', 'data-kbm': 'pv-custom' },
            h('span', { className: 'kbpv-fl' }, m('kb.pv.custom.title')),
            h('div', { className: 'kbpv-mrows' }, items.map((x) => h('div', { className: 'kbpv-mrow', key: x.id, 'data-kbm': 'pv-custom-row', 'data-kbm-id': x.id },
              h('span', { className: 'kbm-in-input kbpv-in kbpv-mono kbpv-static', title: x.name !== '' ? x.name : x.id }, x.id),
              h('span', { className: 'kbpv-hint' }, x.proto),
              h('button', { type: 'button', className: 'kbpv-ib kbpv-ib-danger', 'data-kbm': 'pv-custom-del', disabled: ro || ui.busy === true, 'aria-label': m('kb.pv.custom.remove', { id: x.id }), title: m('kb.pv.custom.remove', { id: x.id }),
                onClick: async () => { const out = await run(() => kbCompanionRemove(route, x.id).then(() => true), 'kb.pv.save.err', route); if (out === true) patch({ busy: false }) } }, Ic('trash', 15))))),
            h('p', { className: 'kbpv-hint' }, m('kb.pv.custom.hint')))
        }
        // ── Edit panel ──
        const renderEdit = () => {
          const { id: route, worker } = ui.drawer
          const label = pvLabel(route)
          const bloc = kbMParkBlock(route, KBM.userProviders, KBM.baseProviders)
          const ks = keyOf(route)
          const urlBad = dr.url.trim() !== '' && !kbPvUrlOk(dr.url)
          const served = new Set((dr.newSubscription ? dr.cands || [] : KBM.models.filter((mo) => mo.route === route)).map((mo) => mo.id))
          const emptySelection = route === chatRoute && dr.pick != null && !Object.values(dr.pick).some(Boolean)
          return h(PvDrawer, {
            label: m('kb.pv.edit', { slug: route }), onClose: closeAll,
            head: worker ? h('span', { className: 'kbpv-dh' }, h(LogoTile, { p: worker }), h('span', { className: 'kbpv-dt' }, worker.nom)) : h('span', { className: 'kbpv-dh' }, h('span', { className: 'kbpv-logo' }, h(LogoProv, { route, taille: 20 })), h('span', { className: 'kbpv-dt' }, label)),
            footer: [h('button', { key: 'c', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kbm': 'pv-cancel', onClick: closeAll }, m('kb.pv.cancel')),
              h('button', { key: 'a', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kbm': 'pv-apply', disabled: ui.busy === true || urlBad || ro || emptySelection, onClick: () => doSave(route) }, m(kbSheetAnyway(dr) ? 'kb.sh.apply.anyway' : 'kb.pv.apply'))],
          },
          ui.err ? h('div', { className: 'kbpv-fail', role: 'alert', 'data-kbm': 'pv-fail' }, ui.err) : null,
          worker ? renderWay(worker, 'api') : null,
          // The key, what the provider says about it, the models (all of them, ticked as the route serves them) and the custom models.
          h(PvSheetBody, { d: dr, set: setD, route, keyState: ks, custom: dr.custom === true, ro, served }),
          kbsCanPool(route) ? h(KbPoolSection, { key: route, route, ro }) : null,
          dr.custom === true || route === chatRoute ? null : renderCustomModels(route),
          route === chatRoute ? null : h('button', { type: 'button', className: 'kbpv-adv', 'data-kbm': 'pv-adv', 'aria-expanded': dr.adv === true ? 'true' : 'false', onClick: () => setD({ adv: dr.adv !== true }) }, Ic('chevron', 14), m('kb.pv.customized')),
          dr.adv === true ? h('div', { className: 'kbpv-advbox', 'data-kbm': 'pv-advbox' },
            dr.custom === true ? h(PvField, { id: 'pv-name', label: m('kb.pv.name') }, h('input', { id: 'pv-name', className: 'kbm-in-input kbpv-in', placeholder: route, value: dr.name, onChange: (ev) => setD({ name: ev.target.value }) })) : null,
            h(PvField, { id: 'pv-url', label: m('kb.pv.url'), err: urlBad ? m('kb.pv.err.url') : null }, h('input', { id: 'pv-url', className: 'kbm-in-input kbpv-in kbpv-mono', placeholder: m('kb.pv.url.default'), value: dr.url, onChange: (ev) => setD({ url: ev.target.value }) })),
            dr.custom === true ? h(PvField, { id: 'pv-proto', label: m('kb.pv.proto') }, h('select', { id: 'pv-proto', className: 'kbm-in-input kbpv-in', value: dr.proto, onChange: (ev) => setD({ proto: ev.target.value }) }, PV_PROTOS.map((x) => h('option', { key: x[0], value: x[0] }, m(x[1]))))) : null) : null,
          dr.newSubscription ? null : h('div', { className: 'kbpv-zone' },
            h('div', { className: 'kbpv-z' }, h('div', null, h('b', null, m('kb.pv.zone.off')), h('span', null, m('kb.pv.zone.off.d'))),
              renderSwitch({ route, on: true, locked: ro || KBM.parkHost !== true || bloc !== null, why: KBM.parkHost !== true ? m('kb.pv.hostnote') : bloc === 'managed' ? m('kb.prov.off.managed') : (bloc === 'profile' ? m('kb.prov.off.locked') : m('kb.prov.off.disable', { slug: route })) })),
            h('div', { className: 'kbpv-z' }, h('div', null, h('b', null, m('kb.pv.zone.del')), h('span', null, m('kb.pv.zone.del.d'))),
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline kbpv-danger', disabled: ro || bloc !== null, 'data-kbm': 'pv-delete', onClick: () => patch({ dlg: { type: 'del', id: route }, typed: '' }) }, m('kb.pv.menu.delete')))))
        }

        // ── DeepSeek panel: key (official only), then the folded custom settings; the account adapter shows its catalog directly ──
        const renderDsEdit = () => {
          const ns = ui.drawer.id
          const card = dsCards.filter((c) => c.ns === ns)[0]
          const v = KBM.ds[ns]
          if (card === undefined || v === undefined) return null
          const official = ns === 'llm-deepseek'
          const urlBad = official && dr.url !== undefined && dr.url.trim() !== '' && !kbPvUrlOk(dr.url)
          const rowsBad = dr.touched === true && dr.restoreModels !== true && kbDsValidate(dr.rows) !== null
          const inherited = Array.isArray(v.base.models) ? v.base.models : v.value.models
          const defaults = { ctx: Number.isInteger(v.value.defaultContextWindow) ? kbDsFormatCapacity(v.value.defaultContextWindow) : '', max: Number.isInteger(v.value.maxTokens) ? kbDsFormatCapacity(v.value.maxTokens) : '' }
          const stored = KBM.dsKey.configured
          const catalog = h(DsModels, { d: dr, set: setD, inherited, defaults })
          return h(PvDrawer, {
            label: m('kb.pv.edit', { slug: card.provider }), onClose: closeAll,
            head: h('span', { className: 'kbpv-dh' }, h('span', { className: 'kbpv-logo' }, h(LogoProv, { route: 'deepseek', taille: 20 })), h('span', { className: 'kbpv-dt' }, card.name)),
            footer: [h('button', { key: 'c', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kbm': 'pv-cancel', onClick: closeAll }, m('kb.pv.cancel')),
              h('button', { key: 'a', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kbm': 'pv-apply', disabled: ui.busy === true || urlBad || rowsBad || ro, onClick: () => doDsSave(ns) }, m('kb.pv.apply'))],
          },
          ui.err ? h('div', { className: 'kbpv-fail', role: 'alert', 'data-kbm': 'pv-fail' }, ui.err) : null,
          official ? h(PvField, { id: 'pv-key', label: m('kb.prov.add.cle.label'), hint: m('kb.prov.add.cle.note') },
            h('span', { className: 'kbpv-keyrow' },
              h('input', { id: 'pv-key', className: 'kbm-in-input kbpv-in', type: dr.voir === true ? 'text' : 'password', autoComplete: 'off', spellCheck: false, 'data-kbm': 'pv-key',
                placeholder: m(stored === true ? 'kb.pv.key.ph.set' : 'kb.pv.key.ph.blank'), value: dr.key, onChange: (ev) => setD({ key: ev.target.value }) }),
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', tabIndex: -1, onClick: () => setD({ voir: dr.voir !== true }) }, m(dr.voir === true ? 'kb.prov.add.cle.cacher' : 'kb.prov.add.cle.voir')))) : h('p', { className: 'kbpv-hint', 'data-kbm': 'ds-account-note' }, m('kb.ds.account.note')),
          official ? h('button', { type: 'button', className: 'kbpv-adv', 'data-kbm': 'pv-adv', 'aria-expanded': dr.adv === true ? 'true' : 'false', onClick: () => setD({ adv: dr.adv !== true }) }, Ic('chevron', 14), m('kb.pv.customized')) : null,
          official ? (dr.adv === true ? h('div', { className: 'kbpv-advbox', 'data-kbm': 'pv-advbox' },
            h(PvField, { id: 'pv-url', label: m('kb.pv.url'), err: urlBad ? m('kb.pv.err.url') : null, hint: urlBad ? null : m('kb.ds.url.hint') }, h('input', { id: 'pv-url', className: 'kbm-in-input kbpv-in kbpv-mono', placeholder: 'https://api.deepseek.com', value: dr.url, onChange: (ev) => setD({ url: ev.target.value }) })),
            catalog) : null) : catalog)
        }

        // ── Add panel: the catalog picker keeps its search, groups, icons and keyboard ──
        const renderAdd = () => {
          const worker = ui.drawer.worker
          const catalog = dr.tab === 'catalog'
          const q = dr.q.trim().toLowerCase()
          const catalogRows = [{ id: chatRoute, nom: chatName, env: '', url: '' }, ...subscriptions, ...KB_CATALOGUE.filter(p => p.id !== chatRoute && !subscriptionFor(p.id))]
          const filtre = catalogRows.filter((p) => q === '' || p.nom.toLowerCase().indexOf(q) >= 0 || p.id.indexOf(q) >= 0 || String(p.env).toLowerCase().indexOf(q) >= 0)
          let sections
          if (q !== '') sections = [{ id: 'res', titre: m(filtre.length === 1 ? 'kb.prov.add.resultat1' : 'kb.prov.add.resultatsN', { n: filtre.length }), items: filtre }]
          else {
            const last = (arr) => arr.filter((p) => taken.indexOf(p.id) < 0).concat(arr.filter((p) => taken.indexOf(p.id) >= 0))
            const libres = filtre.filter((p) => p.libre === true)
            const pop = POPULAIRES.map((id) => filtre.find((p) => p.id === id)).filter((p) => p !== undefined && p.libre !== true)
            const vus = new Set(libres.concat(pop).map((p) => p.id))
            const reste = filtre.filter((p) => !vus.has(p.id))
            sections = [{ id: 'free', titre: m('kb.prov.add.grp.free'), items: last(libres) }, { id: 'pop', titre: m('kb.prov.add.grp.pop'), items: last(pop) },
              { id: 'tous', titre: m('kb.prov.add.grp.tous') + ' · ' + String(reste.length), items: last(reste) }].filter((sec) => sec.items.length > 0)
          }
          const ordre = []
          for (const sec of sections) for (const p of sec.items) if (taken.indexOf(p.id) < 0) ordre.push(p)
          const preset = catalog && dr.prov ? catDe(dr.prov) : null
          const choose = (p) => {
            if (subscriptionFor(p.id)) return openSubscription(p)
            if (p.id === chatRoute) {
              setDr({ ...pvEditDraft(chatRoute), custom: false, newSubscription: true })
              patch({ drawer: { mode: 'edit', id: chatRoute }, err: null })
              return
            }
            setDr((d) => ({ ...d, prov: p.id, id: p.id, url: p.url, adv: d.adv === true || p.modele === true || p.url === '', liste: false, q: '', act: 0 }))
            setTimeout(() => { try { const el = document.getElementById('pv-key'); if (el) el.focus() } catch (e) { /* best-effort */ } }, 30)
          }
          const move = (delta) => {
            if (ordre.length === 0) return
            setDr((d) => ({ ...d, act: (((d.act || 0) + delta) % ordre.length + ordre.length) % ordre.length }))
            setTimeout(() => { try { const el = document.querySelector('.kbpv-opt-act'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }) } catch (e) { /* best-effort */ } }, 0)
          }
          const block = subscriptionFor(dr.id.trim().toLowerCase()) ? 'taken' : kbPvAddBlock(dr, taken)
          const renderCombo = () => h('div', { className: 'kbpv-cb' },
            h('button', { type: 'button', className: 'kbpv-cb-btn', 'data-kbm': 'prov-combo', 'aria-haspopup': 'listbox', 'aria-expanded': dr.liste === true ? 'true' : 'false', onClick: () => setD({ liste: dr.liste !== true }) },
              preset !== null
                ? h('span', { className: 'kbpv-cb-val' }, h(LogoTile, { p: preset, taille: 14, tuile: 26 }), h('span', null, preset.nom), preset.libre === true ? h(BadgeFree, { slug: preset.id, petit: true }) : null)
                : h('span', { className: 'kbpv-cb-ph' }, m('kb.prov.add.choisir')),
              h('span', { className: 'kbpv-cb-chev' }, Ic('chevron', 14))),
            dr.liste === true ? h('div', { className: 'kbpv-cb-pop', 'data-kbm': 'prov-picker' },
              h('span', { className: 'kbm-in-wrap kbpv-cb-q' }, Loupe(),
                h('input', { className: 'kbm-in-input', type: 'search', placeholder: m('kb.prov.add.chercher'), 'aria-label': m('kb.prov.add.chercher'), value: dr.q, autoFocus: true, autoComplete: 'off',
                  onChange: (ev) => setD({ q: ev.target.value, act: 0 }),
                  onKeyDown: (ev) => {
                    if (ev.key === 'ArrowDown') { ev.preventDefault(); move(1) }
                    else if (ev.key === 'ArrowUp') { ev.preventDefault(); move(-1) }
                    else if (ev.key === 'Enter') { const pa = ordre[Math.min(dr.act || 0, ordre.length - 1)]; if (pa !== undefined) { ev.preventDefault(); ev.stopPropagation(); choose(pa) } }
                    else if (ev.key === 'Escape') { ev.stopPropagation(); setD({ liste: false }) }
                  } })),
              h('div', { className: 'kbpv-cb-liste', role: 'listbox', 'aria-label': m('kb.prov.add.presets') },
                sections.map((sec) => h('div', { key: sec.id },
                  h('div', { className: 'kbpv-cb-grp' }, sec.titre),
                  sec.items.map((p) => {
                    const deja = taken.indexOf(p.id) >= 0
                    const idx = ordre.indexOf(p)
                    return h('div', { key: p.id, role: 'option', 'aria-selected': dr.prov === p.id ? 'true' : 'false', 'aria-disabled': deja ? 'true' : 'false', 'data-kbm': 'prov-preset', 'data-preset': p.id,
                      className: 'kbpv-opt' + (deja ? ' kbpv-opt-deja' : '') + (idx >= 0 && idx === (dr.act || 0) ? ' kbpv-opt-act' : ''),
                      onClick: deja ? undefined : () => choose(p), onMouseEnter: () => { if (idx >= 0 && idx !== dr.act) setD({ act: idx }) } },
                    h(LogoTile, { p, taille: 16, tuile: 30 }),
                    h('span', { className: 'kbpv-opt-c' }, h('span', { className: 'kbpv-opt-n' }, p.nom), h('span', { className: 'kbpv-opt-e' }, deja ? m('kb.prov.add.deja') : (p.env !== '' ? p.env : String(p.url).replace(/^https?:\/\//, '').replace(/\/+$/, '')))),
                    p.libre === true ? h(BadgeFree, { slug: p.id, petit: true }) : null)
                  }))),
                sections.length === 0 ? h('span', { className: 'kbpv-cb-none' }, m('kb.prov.add.aucun')) : null),
              h('span', { className: 'kbpv-cb-note' }, m('kb.prov.add.pied', { n: KB_CATALOGUE.length }))) : null)
          const keyField = h(PvField, { id: 'pv-key', label: m('kb.prov.add.cle.label'), hint: m(dr.tab === 'custom' ? 'kb.prov.add.cle.note.custom' : 'kb.prov.add.cle.note') },
            h('span', { className: 'kbpv-keyrow' },
              h('input', { id: 'pv-key', className: 'kbm-in-input kbpv-in', type: dr.voir === true ? 'text' : 'password', autoComplete: 'off', spellCheck: false, 'data-kbm': 'prov-key',
                placeholder: m('kb.prov.add.cle.ph'), value: dr.key, onChange: (ev) => setD({ key: ev.target.value }) }),
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', tabIndex: -1, onClick: () => setD({ voir: dr.voir !== true }) }, m(dr.voir === true ? 'kb.prov.add.cle.cacher' : 'kb.prov.add.cle.voir'))))
          const tab = (id, key) => h('button', { key: id, type: 'button', role: 'tab', 'aria-selected': dr.tab === id ? 'true' : 'false', className: 'kbpv-tab' + (dr.tab === id ? ' kbpv-tab-on' : ''), 'data-kbm': 'prov-mode-' + (id === 'catalog' ? 'catalogue' : 'perso'),
            onClick: () => { if (dr.tab !== id) setDr({ ...pvAddDraft(), tab: id, liste: id === 'catalog' }) } }, m(key))
          return h(PvDrawer, {
            label: worker ? worker.nom : m('kb.pv.title.add'), onClose: closeAll,
            head: worker ? h('span', { className: 'kbpv-dh' }, h(LogoTile, { p: worker }), h('span', { className: 'kbpv-dt' }, worker.nom)) : h('span', { className: 'kbpv-dt' }, m('kb.pv.title.add')),
            footer: [h('button', { key: 'c', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', onClick: closeAll }, m('kb.pv.cancel')),
              h('button', { key: 'a', type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kbm': 'prov-ok', disabled: ui.busy === true || block !== null || ro, title: block !== null ? m('kb.pv.err.' + block) : undefined, onClick: doCreate }, m(catalog ? 'kb.pv.apply' : 'kb.pv.create'))],
          },
          ui.err ? h('div', { className: 'kbpv-fail', role: 'alert', 'data-kbm': 'pv-fail' }, ui.err) : null,
          worker ? renderWay(worker, 'api') : h('div', { className: 'kbpv-tabs', role: 'tablist', 'data-kbm': 'prov-mode' }, tab('catalog', 'kb.prov.add.tab.cat'), tab('custom', 'kb.prov.add.tab.perso')),
          worker ? null : h('p', { className: 'kbpv-desc' }, m(catalog ? 'kb.prov.add.desc.cat' : 'kb.prov.add.desc.perso')),
          catalog && !worker ? h('div', { className: 'kbpv-fld' }, h('span', { className: 'kbpv-fl' }, m('kb.prov.add.fournisseur')), renderCombo(),
            preset !== null ? h('div', { className: 'kbpv-pinfo', 'data-kbm': 'prov-host' }, h(LogoTile, { p: preset, taille: 22, tuile: 40 }),
              h('span', { className: 'kbpv-pinfo-c' }, h('span', { className: 'kbpv-pinfo-n' }, preset.nom, preset.libre === true ? h(BadgeFree, { slug: preset.id, petit: true }) : null),
                h('span', { className: 'kbpv-pinfo-h' + (dr.url === '' || dr.url.indexOf('${') >= 0 ? ' kbpv-pinfo-warn' : '') }, dr.url === '' || dr.url.indexOf('${') >= 0 ? m('kb.prov.add.url.a.completer') : String(dr.url).replace(/^https?:\/\//, '').replace(/\/+$/, '')))) : null) : null,
          catalog && preset === null ? null : keyFieldFor(),
          null)
          function keyFieldFor () {
            if (catalog) {
              return [keyField,
                h('button', { key: 'adv', type: 'button', className: 'kbpv-adv', 'data-kbm': 'pv-adv', 'aria-expanded': dr.adv === true ? 'true' : 'false', onClick: () => setD({ adv: dr.adv !== true }) }, Ic('chevron', 14), m('kb.prov.add.reglages')),
                dr.adv === true ? h('div', { key: 'box', className: 'kbpv-advbox' },
                  h(PvField, { id: 'pv-slug', label: m('kb.prov.add.slug'), err: dr.id !== '' && (block === 'slug' || block === 'taken') ? m('kb.pv.err.' + block) : null }, h('input', { id: 'pv-slug', className: 'kbm-in-input kbpv-in kbpv-mono', value: dr.id, onChange: (ev) => setD({ id: ev.target.value.toLowerCase() }) })),
                  h(PvField, { id: 'pv-url', label: m('kb.pv.url'), err: dr.url !== '' && (block === 'url' || block === 'template') ? m('kb.pv.err.' + block) : null }, h('input', { id: 'pv-url', className: 'kbm-in-input kbpv-in kbpv-mono', value: dr.url, onChange: (ev) => setD({ url: ev.target.value }) }))) : null]
            }
            return [
              h(PvField, { key: 'id', id: 'pv-slug', label: m('kb.pv.provider.id'), hint: m('kb.pv.provider.id.hint'), err: dr.id !== '' && (block === 'slug' || block === 'taken') ? m('kb.pv.err.' + block) : null },
                h('input', { id: 'pv-slug', className: 'kbm-in-input kbpv-in kbpv-mono', placeholder: 'acme-gateway', autoComplete: 'off', value: dr.id, onChange: (ev) => setD({ id: ev.target.value.toLowerCase() }) })),
              h(PvField, { key: 'nm', id: 'pv-name', label: m('kb.pv.name') }, h('input', { id: 'pv-name', className: 'kbm-in-input kbpv-in', placeholder: m('kb.pv.name'), value: dr.name, onChange: (ev) => setD({ name: ev.target.value }) })),
              h(PvField, { key: 'url', id: 'pv-url', label: m('kb.pv.url'), err: dr.url !== '' && (block === 'url' || block === 'template') ? m('kb.pv.err.' + block) : null },
                h('input', { id: 'pv-url', className: 'kbm-in-input kbpv-in kbpv-mono', placeholder: 'https://gateway.example/v1', value: dr.url, onChange: (ev) => setD({ url: ev.target.value }) })),
              h(PvField, { key: 'pr', id: 'pv-proto', label: m('kb.pv.proto') }, h('select', { id: 'pv-proto', className: 'kbm-in-input kbpv-in', value: dr.proto, onChange: (ev) => setD({ proto: ev.target.value }) }, PV_PROTOS.map((x) => h('option', { key: x[0], value: x[0] }, m(x[1]))))),
              keyField,
              h(PvModels, { key: 'mo', d: dr, set: setD, custom: true, required: true, probe: kbFetchProbe(null, dr), blocked: dr.url.trim() !== '' && !kbPvUrlOk(dr.url) ? m('kb.pv.err.url') : null, slug: null })]
          }
        }

        // The provider of the API way exists but is switched off: its sheet cannot be edited before it is back.
        const renderParked = () => {
          const { worker: p, id } = ui.drawer
          const back = async () => { await doEnable(id); setUi(u => (u.drawer?.mode === 'parked' && u.err === null ? { ...u, drawer: null, note: m('kb.pv.saved') } : u)) }
          return h(PvDrawer, {
            label: p.nom, onClose: closeAll,
            head: h('span', { className: 'kbpv-dh' }, h(LogoTile, { p }), h('span', { className: 'kbpv-dt' }, p.nom)),
            footer: h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', onClick: closeAll }, m('kb.pv.close'))
          }, ui.err ? h('div', { className: 'kbpv-fail', role: 'alert' }, ui.err) : null, renderWay(p, 'api'),
          h('p', { className: 'kbpv-hint' }, m('kb.way.parked', { api: p.apiName })),
          h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-ky-cli-action': 'unpark', disabled: ro || ui.busy === true || KBM.parkHost !== true, onClick: back }, m('kb.way.enable', { api: p.apiName })))
        }

        // ── dialogs: disable (as before) and delete (typed confirmation) ──
        const renderDialogs = () => {
          if (ui.dlg === null) return null
          const route = ui.dlg.id
          const label = pvLabel(route)
          const close = () => patch({ dlg: null, typed: '' })
          if (ui.dlg.type === 'off') {
            // A built-in provider is switched off through the host's pluginManager (`ui.dlg.base`): the sentence names the
            // display name, not the engine's slug, and says what it means for the sessions using its models.
            const base = ui.dlg.base === true
            const shown = typeof ui.dlg.name === 'string' && ui.dlg.name !== '' ? ui.dlg.name : route
            return h('div', { className: 'kbm-mdl-root', 'data-kbm': 'prov-off-dialog', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) close() } },
              h('div', { className: 'kbm-mdl-mask' }),
              h('div', { className: 'kbm-mdl-dialog kbmp-mdl kbmp-off-dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': m('kb.prov.off.dlg.title', { slug: shown }) },
                h('div', { className: 'kbm-mdl-header' }, h('div', { className: 'kbm-mdl-title' }, m('kb.prov.off.dlg.title', { slug: shown }))),
                h('div', { className: 'kbm-mdl-body kbmp-off-dlg-body' }, h('p', null, m(base ? 'kb.prov.off.dlg.body.ds' : 'kb.prov.off.dlg.body', { slug: shown })),
                  h('div', { className: 'kbmp-off-dlg-act' },
                    h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kbm': 'prov-off-cancel', onClick: close }, m('kb.prov.off.dlg.cancel')),
                    h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kbm': 'prov-off-ok', onClick: () => (base ? doBaseSet(route, false) : doDisable(route)) }, m('kb.prov.off.dlg.ok'))))))
          }
          const n = countOf(route)
          const okType = ui.typed.trim() === route
          return h('div', { className: 'kbm-mdl-root', 'data-kbm': 'prov-del-dialog', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) close() } },
            h('div', { className: 'kbm-mdl-mask' }),
            h('div', { className: 'kbm-mdl-dialog kbmp-mdl kbmp-off-dlg', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': m('kb.pv.del.title', { slug: label }) },
              h('div', { className: 'kbm-mdl-header' }, h('div', { className: 'kbm-mdl-title' }, m('kb.pv.del.title', { slug: label }))),
              h('div', { className: 'kbm-mdl-body kbmp-off-dlg-body' }, h('p', null, m(n === 1 ? 'kb.pv.del.body1' : 'kb.pv.del.body', { n })),
                h('label', { className: 'kbpv-fld' }, h('span', { className: 'kbpv-fl' }, m('kb.pv.del.type', { slug: route })),
                  h('input', { className: 'kbm-in-input kbpv-in kbpv-mono', autoComplete: 'off', autoFocus: true, 'data-kbm': 'prov-del-type', value: ui.typed, onChange: (ev) => patch({ typed: ev.target.value }) })),
                h('div', { className: 'kbmp-off-dlg-act' },
                  h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kbm': 'prov-del-instead', onClick: () => patch({ dlg: { type: 'off', id: route }, typed: '' }) }, m('kb.pv.del.instead')),
                  h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-outline', 'data-kbm': 'prov-del-cancel', onClick: close }, m('kb.prov.off.dlg.cancel')),
                  h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbpv-danger-fill', 'data-kbm': 'prov-del-ok', disabled: !okType || ui.busy === true, onClick: () => doDelete(route) }, m('kb.pv.del.ok'))))))
        }

        // ── the list ──
        if (routes.length === 0 && parkedShown.length === 0 && dsCards.length === 0 && ui.drawer === null && tier !== 'all' && tier !== 'premium') {
          return h('div', { className: 'kbmp-empty', 'data-kbm': 'prov-empty' }, m('kb.models.prov.empty'),
            h('div', { className: 'kbmp-prov-addct' }, h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kbm': 'prov-add', disabled: ro, onClick: openAdd }, Ic('plus', 14), m('kb.prov.add'))))
        }
        // ── a built-in DeepSeek card ──
        const renderDsCard = (c) => {
          const official = c.ns === 'llm-deepseek'
          const view = KBM.ds[c.ns]
          // The host's plugin row: `known` = there is something to switch; `off` = the row is disabled in DSH right now.
          const known = KBM.baseHost === true && kbDsBaseKnown(KBM.baseRows, c.provider)
          const off = kbDsBaseOff(KBM.baseRows, c.provider)
          // A switched-off row has no settings namespace left: its model count is unknown. A namespace that exists but declares
          // no catalog still counts zero, as before.
          const count = view === undefined ? null : (Array.isArray(view.value.models) ? view.value.models.length : 0)
          const ks = official && off !== true ? (KBM.dsKey.configured === true ? 'ok' : (KBM.dsKey.configured === false ? 'missing' : 'unknown')) : 'none'
          const why = ro ? m('kb.models.readonly') : (known !== true ? m('kb.pv.hostnote') : (off ? m('kb.prov.off.enable', { slug: c.name }) : m('kb.prov.off.disable', { slug: c.name })))
          return h('div', { key: c.ns, className: 'kbpv-card' + (off ? ' kbpv-off' : ''), 'data-kbm': off ? 'prov-card-off' : 'prov-card', 'data-prov': c.provider },
            h('span', { className: 'kbpv-logo' }, h(LogoProv, { route: 'deepseek', taille: 30 })),
            h('div', { className: 'kbpv-cbody' },
              h('span', { className: 'kbpv-nm' },
                off || view === undefined || ro ? h('span', { className: 'kbpv-link kbpv-static' }, c.name)
                  : h('button', { type: 'button', className: 'kbpv-link', 'data-kbm': 'prov-voir', 'aria-label': m('kb.pv.edit', { slug: c.name }), onClick: () => openDs(c.ns) }, c.name),
                ks === 'none' ? null : h('i', { className: 'kbpv-kd kbpv-kd-' + ks, title: m(ks === 'ok' ? 'kb.pv.key.ok' : (ks === 'missing' ? 'kb.pv.key.missing' : 'kb.pv.key.unknown')) })),
              h('span', { className: 'kbpv-meta', 'data-kbm': 'prov-name' },
                h('span', { className: 'kbpv-tag' }, m('kb.pv.builtin')),
                off ? h('span', { className: 'kbpv-tag', 'data-kbm': 'prov-off-badge' }, m('kb.prov.off.badge')) : null,
                h(CardIcon, { icon: 'cube', n: count === null ? '—' : count, tip: count === null ? m('kb.pv.builtin') : String(count) + ' ' + m(count === 1 ? 'kb.models.prov.model1' : 'kb.models.prov.modelN'), kbm: 'prov-ds-count' }),
                ks === 'none' ? null : h(CardIcon, { icon: 'key', n: 1, tip: m('kb.pv.ico.key1', { n: 1 }), kbm: 'prov-keys' }))),
            h('div', { className: 'kbpv-right' },
              h('div', { className: 'kbpv-acts' },
                renderSwitch({ route: c.provider, on: off !== true, locked: ro || known !== true, why: why, base: true, name: c.name }))))
        }
        // The cards in the order they have always had, each with whether it waits (no key yet, or switched off).
        const wordsOf = (route) => route + ' ' + pvLabel(route) + ' ' + KBM.models.filter((mo) => mo.route === route).map((mo) => mo.id + ' ' + (mo.name || '')).join(' ')
        const allCards0 = dsCards.map((c) => ({ node: renderDsCard(c), tier: 'premium', waiting: (c.ns === 'llm-deepseek' && KBM.dsKey.configured === false) || kbDsBaseOff(KBM.baseRows, c.provider), hay: c.provider + ' ' + c.name + ' deepseek' }))
          .concat(routes.map((route) => ({ node: renderCard({ route }), route, tier: kbPvTier(route, kbMOBJ(KBM.userProviders)[route]), waiting: keyOf(route) === 'missing', hay: wordsOf(route), cloud: route === 'kybernos' })))
          .concat(parkedShown.map((p) => ({ node: renderCard({ route: p.slug, off: true }), tier: kbPvTier(p.slug, null), waiting: true, hay: p.slug + ' ' + p.models.join(' ') })))
        // A free-with-your-own-key provider with no working key is its « Add » card (FreeKeyCard), at the end of the grid, never folded;
        // the ordinary card of one that works comes back as that card, open, from its menu (UI.fkOpen) to change the key.
        const fkDone = (note) => { UI.fkOpen = null; patch({ note }); kbmNotify() }
        const fkCards = KB_FREE_KEYS.filter((e) => UI.fkOpen === e.id || routes.indexOf(e.id) < 0 || keyOf(e.id) !== 'ok')
          .map((e) => ({ node: h(FreeKeyCard, { key: 'fk-' + e.id + (UI.fkOpen === e.id ? '-open' : ''), e, open: UI.fkOpen === e.id, onDone: fkDone, onClose: () => { if (UI.fkOpen === e.id) { UI.fkOpen = null; kbmNotify() } } }), tier: 'free', waiting: false, hay: e.id + ' ' + e.nom, fk: e.id }))
        const fkIds = fkCards.map((x) => x.fk)
        const subscriptionCards = subscriptions.map(p => ({
          route: p.id, tier: 'premium', waiting: false, hay: wordsOf(p.id) + ' ' + p.app,
          node: h('div', { key: p.id, className: 'kbpv-card kbpv-sub-card', 'data-ky-subscription': p.id, 'data-prov': p.id, onClick: kbPvCardOpen(() => openSubscription(p)) },
            h(LogoTile, { p, taille: 30, tuile: 46 }),
            h('span', { className: 'kbpv-cbody' }, h('span', { className: 'kbpv-nm' }, h('button', { type: 'button', className: 'kbpv-link', onClick: () => openSubscription(p) }, p.nom)), h('span', { className: 'kbpv-meta' }, h('span', { className: 'kbpv-one' }, [p.worker && cliOn(p) ? p.app : null, apiOn(p) ? p.apiName : null].filter(Boolean).join(' + ') || p.app))),
            h('div', { className: 'kbpv-right' }, h(SubscriptionSwitch, { p, ro, on: cliOn(p), apiRoute: !cliOn(p) && apiOn(p) ? p.api : null, open: () => openSubscription(p), offApi: (route) => patch({ dlg: { type: 'off', id: route } }) })))
        }))
        const tp = kbsTokenPass()
        const tokenPassCard = tp && tp.available ? {
          route: tp.id, tier: 'premium', waiting: false, hay: tp.id + ' ' + tp.t,
          node: h('div', { key: tp.id, className: 'kbpv-card kbpv-sub-card', 'data-kbm': 'prov-token-pass', 'data-prov': tp.id, onClick: kbPvCardOpen(() => openAdd(tp.id)) },
            h(LogoTile, { p: tp.entry, taille: 30, tuile: 46 }),
            h('span', { className: 'kbpv-cbody' }, h('span', { className: 'kbpv-nm' }, h('button', { type: 'button', className: 'kbpv-link', onClick: () => openAdd(tp.id) }, tp.t)), h('span', { className: 'kbpv-meta' }, h('span', { className: 'kbpv-one' }, tp.description))),
            h('div', { className: 'kbpv-right' }, h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kbm': 'prov-token-pass-setup', onClick: (ev) => { ev.stopPropagation(); openAdd(tp.id) } }, say(['Configurer', 'Set up']))))
        } : null
        const allCards = subscriptionCards.concat(tokenPassCard === null ? [] : [tokenPassCard], allCards0.filter((x) => fkIds.indexOf(x.route) < 0), fkCards)
        const cards = tier === 'all' ? allCards : allCards.filter((x) => x.tier === tier)
        // While a search is typed the answer is the matching providers, all of them (a provider with no key included), with no fold and no Cloud card.
        const searching = String(UI.pq).trim() !== ''
        // The Kybernos Cloud card (first cell of the grid) IS the « kybernos » provider while the account is connected: its plain card is not drawn
        // beside it. Not when the account is known to be disconnected (a « kybernos » route written by hand would be unreachable), nor in a search
        // result, where the Cloud card steps aside and the provider has to be findable.
        const listed = cards.filter((x) => !(x.cloud === true && KBM.cloud !== false))
        const hits = searching ? kbPvSearch(cards, UI.pq) : listed
        const showGpu = tier !== 'free' && tier !== 'local' && (!searching || kbPvSearch([{ hay: wordsOf('kybernos-gpu') + ' Kybernos GPU' }], UI.pq).length > 0)
        const fold = kbPvFold(listed.map((x) => x.waiting))
        const ready = listed.filter((x) => !x.waiting)
        const waiting = listed.filter((x) => x.waiting)
        return h('div', { className: 'kbpv', 'data-kbm': 'prov-list' },
          h('div', { className: 'kbpv-head' },
            h('span', { className: 'kbm-in-wrap kbmp-search kbpv-search' }, Loupe(),
              h('input', { className: 'kbm-in-input', type: 'search', placeholder: m('kb.pv.search'), 'aria-label': m('kb.pv.search'), 'data-kbm': 'prov-search', value: UI.pq, onChange: (ev) => uiSet('pq', ev.target.value) })),
            h('span', { className: 'kbpv-grow' }),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kbm': 'prov-add', disabled: ro, title: ro ? m('kb.models.readonly') : undefined, onClick: openAdd }, Ic('plus', 14), m('kb.prov.add')),
            h('span', { className: 'kbpv-menuwrap' },
              h('button', { type: 'button', className: 'kbpv-ib', 'data-kbm': 'prov-head-more', 'aria-haspopup': 'menu', 'aria-expanded': ui.menu === '__head' ? 'true' : 'false', 'aria-label': m('kb.pv.more.page'), title: m('kb.pv.more.page'), onClick: (ev) => { ev.stopPropagation(); patch({ menu: ui.menu === '__head' ? null : '__head' }) } }, Ic('more', 16)),
              ui.menu === '__head' ? h('div', { className: 'kbpv-menu kbpv-menu-head', role: 'menu', onClick: (ev) => ev.stopPropagation() },
                h('button', { type: 'button', role: 'menuitem', 'data-kbm': 'native-open', onClick: () => { patch({ menu: null }); kbNatOpen() } }, Ic('external', 14), m('kb.nat.open')),
                h('button', { type: 'button', role: 'menuitem', 'aria-checked': kbNatPrefGet() === true ? 'true' : 'false', 'data-kbm': 'native-hide', onClick: () => { kbNatPrefSet(kbNatPrefGet() !== true); kbNatApply(); patch({ menu: null }) } }, Ic(kbNatPrefGet() === true ? 'check' : 'eye', 14), m('kb.nat.hide'))) : null)),
          ui.note !== null ? h('div', { className: 'kbpv-note', role: 'status', 'data-kbm': 'prov-ok' }, h('span', null, ui.note), h('button', { type: 'button', className: 'kbpv-ib', 'aria-label': m('kb.pv.close'), onClick: () => patch({ note: null }) }, Ic('x', 14))) : null,
          ui.err !== null && ui.drawer === null ? h('div', { className: 'kbpv-fail', role: 'alert', 'data-kbm': 'prov-off-err' }, ui.err) : null,
          KBM.parkHost !== true ? h('div', { className: 'kbpv-hostnote', role: 'status', 'data-kbm': 'park-host-note' }, Ic('info', 14), m('kb.pv.hostnote')) : null,
          h('div', { className: 'kbpv-cards', 'data-kbm': 'prov-cards' },
            // The Kybernos Cloud card is the first cell of the grid, full width, before the first provider: above the tabs it pushed them down
            // on this tab only, so they jumped 85 px between Providers and Models. A component, not a call: KybernosHero owns hooks.
            searching || tier === 'free' || tier === 'local' ? null : h(KybernosHero, { key: 'kb-hero' }),
            showGpu ? h(GpuProvider, { key: 'kb-gpu', ro }) : null,
            // With the fold open the waiting cards are drawn once, under it: the grid above keeps only the ones that work.
            (searching ? hits : (fold.fold ? ready : listed)).map((x) => x.node)),
          searching && !showGpu && hits.length === 0 ? h('p', { className: 'kbpv-hint', role: 'status', 'data-kbm': 'prov-nomatch' }, m('kb.pv.search.none')) : null,
          fold.fold && !searching ? h('button', { type: 'button', className: 'kbpv-fold', 'data-kbm': 'prov-wait-toggle', 'aria-expanded': ui.waitOpen ? 'true' : 'false', onClick: () => patch({ waitOpen: !ui.waitOpen }) },
            h('span', { className: 'kbpv-fold-chev' + (ui.waitOpen ? ' open' : ''), 'aria-hidden': 'true' }, Ic('chevron', 13)), m('kb.pv.wait.n', { n: fold.waiting })) : null,
          fold.fold && !searching && ui.waitOpen ? h('p', { className: 'kbpv-fold-hint', 'data-kbm': 'prov-wait-hint' }, m('kb.pv.wait.hint')) : null,
          fold.fold && !searching && ui.waitOpen ? h('div', { className: 'kbpv-cards kbpv-cards-wait', 'data-kbm': 'prov-cards-wait' }, waiting.map((x) => x.node)) : null,
          ui.drawer !== null && ui.drawer.mode === 'edit' && dr !== null ? renderEdit() : null,
          ui.drawer?.mode === 'parked' ? renderParked() : null,
          ui.drawer?.mode === 'subscription' && ui.drawer.provider.tasksOnly ? h(TasksDrawer, { key: ui.drawer.provider.id, provider: ui.drawer.provider, ro, close: closeAll }) : null,
          ui.drawer?.mode === 'subscription' && !ui.drawer.provider.tasksOnly ? h(SubscriptionDrawer, { key: ui.drawer.provider.id, provider: ui.drawer.provider, way: ui.drawer.provider.worker ? renderWay(ui.drawer.provider, 'cli') : null, ro, close: closeAll, done: note => { closeAll(); patch({ note }) } }) : null,
          ui.drawer !== null && ui.drawer.mode === 'add' && dr !== null ? renderAdd() : null,
          ui.drawer !== null && ui.drawer.mode === 'ds' && dr !== null ? renderDsEdit() : null,
          renderDialogs())
      }
      /** A column header that sorts the list (the same sort the Sort menu drives). */
      const kbmSortHead = (key, label) => {
        const on = UI.tri === key
        return h('button', { type: 'button', className: 'kbmp-thb' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', 'data-kbm': 'sort-' + key,
          title: m('kb.models.sort') + ' · ' + label, onClick: () => uiSet('tri', key) }, label, on ? h('span', { className: 'kbmp-thar' }, Ic('chevron', 10)) : null)
      }
      /** Where models.dev stands: reading, read N min ago, unreachable. A status, not a button: the page reads it by itself. */
      const SyncChip = () => {
        const pair = React.useState(0)
        const tick = pair[1]
        // The age moves on its own, once a minute, without the rest of the panel redrawing.
        React.useEffect(() => {
          const t = setInterval(() => tick((n) => n + 1), 60000)
          return () => clearInterval(t)
        }, [])
        const busy = KBM.syncRunning === true || KBM.models.some((mo) => mo.loading === true)
        const failed = busy !== true && typeof KBM.syncFailAt === 'number'
        let txt
        if (busy === true) txt = KBM.syncRunning === true && KBM.syncTotal > 0 ? m('kb.models.syncbg.count', { a: Math.min(KBM.syncDone, KBM.syncTotal), b: KBM.syncTotal }) : m('kb.models.syncbg.running')
        else if (failed === true) txt = m('kb.models.syncbg.fail')
        else if (typeof KBM.syncAt === 'number') {
          const a = kbSyncAge(KBM.syncAt, Date.now())
          txt = m('kb.models.syncbg.done', { when: m('kb.models.syncbg.' + a.key, { n: a.n }) })
        } else txt = m('kb.models.syncbg.idle')
        return h('span', { className: 'kbmp-syn' + (failed === true ? ' warn' : ''), 'data-kbm': 'sync-state', title: m('kb.models.syncbg.tip') },
          h('span', { className: busy === true ? 'kbmp-spin' : undefined, style: { display: 'inline-flex' } }, Ic('refresh', 13)),
          h('span', null, txt))
      }
      const ListView = () => {
        const rows = uiRows()
        const pages = Math.max(1, Math.ceil(rows.length / ROWS_PAR_PAGE))
        const page = Math.min(Math.max(1, Number(UI.page) || 1), pages)
        const debut = (page - 1) * ROWS_PAR_PAGE
        const pageRows = rows.slice(debut, debut + ROWS_PAR_PAGE)
        const toutes = KBM.models
        // « N of N » is the provider's own count (its card says the same number); the unavailable fold, and its count, belong to the unscoped list.
        const scope = UI.prov === 'all' ? toutes : toutes.filter((mo) => mo.route === UI.prov)
        const downIdx = kbHealthIndex(kbHealthGet())
        const downN = scope.filter((mo) => downIdx[mo.route + '/' + mo.id] !== undefined).length
        // Every filter carries its icon, and so does every option: a provider's logo, the type's glyph, the capability's own colour.
        const tinted = (def, size) => h('span', { style: { color: def.tint, display: 'inline-flex' } }, Ic(def.icon, size))
        const optsProv = [{ v: 'all', t: m('kb.models.allprov'), c: m('kb.models.opt.allprov'), i: Ic('cube', 14) }].concat(uiProvs().map((r) => ({ v: r, t: KBM.live === true ? pvLabel(r) : r, i: h(LogoProv, { route: r, taille: 14 }) })))
        const optsType = [{ v: 'all', t: m('kb.models.alltypes'), c: m('kb.models.opt.alltypes'), i: Ic('filter', 14) }].concat(TYPES.map((t) => ({ v: t.id, t: m(t.t), i: tinted(t, 14) })))
        const optsCap = [{ v: 'all', t: m('kb.models.opt.allcaps'), i: Ic('filter', 14) }].concat(KB_MATRIX
          .map((k) => CAPS.filter((c) => c.k === k)[0])
          .filter((c) => c !== undefined)
          .map((c) => ({ v: c.k, t: m(c.t), i: tinted(c, 14) })))
        const capValues = KB_MATRIX.filter((k) => UI.caps[k] === true)
        return h('div', { className: 'kbmp-listwrap' },
          h('div', { className: 'kbmp-bar' },
            h('span', { className: 'kbm-in-wrap kbmp-search' }, Loupe(),
              h('input', {
                className: 'kbm-in-input', type: 'search', placeholder: m('kb.models.search'),
                'aria-label': m('kb.models.search'), 'data-kbm': 'search', value: UI.q,
                onChange: (ev) => uiSet('q', ev.target.value),
              })),
            h('span', { className: 'kbmp-menus' },
              h(Menu, { id: 'prov', field: 'prov', defaut: 'all', label: m('kb.models.filter.prov'), icon: Ic('cube', 14), options: optsProv }),
              h(Menu, { id: 'type', field: 'type', defaut: 'all', label: m('kb.models.filter.type'), icon: Ic('tag', 14), options: optsType }),
              // All / Premium / Free / Local, right after the type (owner, 2026-12-08): the same four as the Providers tab.
              h(Menu, { id: 'mtier', field: 'mtier', defaut: 'all', label: m('kb.models.filter.tier'), icon: Ic('layers', 14), options: KB_TIERS.map((k) => ({ v: k, t: m('kb.tier.' + k), i: Ic(k === 'local' ? 'cpu' : 'layers', 14) })) }),
              h(Menu, { id: 'cap', multi: true, values: capValues, onToggle: uiCap, onAll: () => { UI.caps = {}; UI.page = 1 }, label: m('kb.models.filter.cap'), icon: Ic('filter', 14), options: optsCap }),
              h(Menu, { id: 'statut', field: 'statut', defaut: 'any', label: m('kb.models.filter.statut'), icon: Ic('link', 14), options: OPT_STATUT() }),
              kbScoreSteps(KBM.scoreOf).length > 0 ? h(Menu, { id: 'score', field: 'score', defaut: 'any', label: m('kb.models.filter.score'), icon: Ic('bars', 14), options: [{ v: 'any', t: m('kb.models.score.any'), i: Ic('bars', 14) }].concat(kbScoreSteps(KBM.scoreOf).map((n) => ({ v: String(n), t: m('kb.models.score.min', { n }), i: Ic('bars', 14) }))) }) : null,
              h(Menu, { id: 'tri', field: 'tri', defaut: 'name', label: m('kb.models.sort'), icon: Ic('sort', 14), options: OPT_TRI() }))),
          h('div', { className: 'kbmp-resbar' },
            h('span', { 'data-kbm': 'count' }, m('kb.models.count', { a: rows.length, b: scope.length })),
            uiFiltre() === true
              ? h('button', { type: 'button', className: 'kbmp-link', 'data-kbm': 'reset', onClick: uiReset }, m('kb.models.reset'))
              : null,
            // The failing ones are folded away; this brings them back, each with its reason on the row.
            downN > 0 && UI.statut !== 'down' && UI.prov === 'all'
              ? h('button', { type: 'button', className: 'kbmp-link', 'data-kbm': 'toggle-down', 'aria-pressed': UI.showDown === true ? 'true' : 'false', onClick: () => uiSet('showDown', UI.showDown !== true) },
                UI.showDown === true ? m('kb.health.hidedown') : m('kb.health.showdown', { n: downN }))
              : null,
            // No score is known yet (a fresh install): a visible way to get them, never an automatic read of two outside sites.
            KBM.live === true && Object.keys(KBM.scoreOf).length === 0
              ? h('button', { type: 'button', className: 'kbmp-link', 'data-kbm': 'scores-load', disabled: KBM.scoresRunning === true, title: m('kb.models.scores.loadHint'), onClick: () => { kbMScoresStart() } },
                KBM.scoresRunning === true ? m('kb.models.scores.refreshing') : m('kb.models.scores.load'))
              : null,
            h('span', { className: 'kbmp-grow' }),
            // models.dev is read in the background: the bar says where that stands (« Sync all » is in the ⋯ menu).
            KBM.live === true ? h(SyncChip, null) : null),
          h('div', { className: 'kbmp-table', 'data-kbm': 'list' },
            // The model's columns live in the MODEL cell (name + line
            // id · route · type · price): the table therefore has only five columns,
            // and none is cut at 556 px.
            h('div', { className: 'kbmp-thead' },
              h('div', { className: 'kbmp-th kbmp-c-model', key: 'model' }, kbmSortHead('name', m('kb.models.col.model'))),
              h('div', { className: 'kbmp-th kbmp-c-prov', key: 'prov' }, kbmSortHead('provider', m('kb.models.col.prov'))),
              h('div', { className: 'kbmp-th kbmp-c-caps', key: 'caps' },
                h('span', { className: 'kbmp-thl' }, m('kb.models.col.caps')),
                h('span', { className: 'kbmp-mx kbmp-mxh', 'data-kbm': 'matrix-head' },
                  KB_MATRIX.map((k) => {
                    const def = CAPS.filter((c) => c.k === k)[0]
                    const on = UI.caps[k] === true
                    return h('button', { type: 'button', key: k, className: 'kbmp-mxc kbmp-mxbtn' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
                      'data-kbm': 'mxfilter-' + k, title: m(def.t) + ' — ' + m('kb.models.mx.filter'), 'aria-label': m('kb.models.mx.filter') + ': ' + m(def.t),
                      onClick: () => uiCap(k) }, h('span', { className: 'kbmp-capi', style: on ? undefined : { color: def.tint } }, Ic(def.icon, 14)))
                  }),
                  h('span', { className: 'kbmp-mxc', key: 'x' }))),
              h('div', { className: 'kbmp-th kbmp-c-context', key: 'context' }, kbmSortHead('context', m('kb.models.col.context'))),
              h('div', { className: 'kbmp-th kbmp-c-source', key: 'source' }, m('kb.models.col.source')),
              h('div', { className: 'kbmp-th kbmp-c-act', key: 'act' })),
            toutes.length === 0 && KBM.loading === true && skelOf() !== null
              ? skelOf().wrap(m('kb.models.loading'), '', [0, 1, 2, 3, 4].map((i) => h('div', { key: 'sk' + i, className: 'kbm-item kbmp-lig kb-sk-row' },
                h('div', { className: 'kbmp-cols' },
                  h('div', { className: 'kbmp-c kbmp-cmodel' }, skelOf().bone(i % 2 === 0 ? '62%' : '48%', 13), skelOf().bone('40%', 10)),
                  h('div', { className: 'kbmp-c kbmp-cprov' }, skelOf().bone(16, 16, 'round'), skelOf().bone('60%', 12)),
                  h('div', { className: 'kbmp-c kbmp-ccaps' }, skelOf().bone(70, 14)),
                  h('div', { className: 'kbmp-c kbmp-cctx' }, skelOf().bone(40, 12)),
                  h('div', { className: 'kbmp-c kbmp-csrc' }, skelOf().bone(70, 12)),
                  h('div', { className: 'kbmp-c kbmp-cact' }, skelOf().bone(18, 18, null, 5))))))
              : null,
            toutes.length === 0 && KBM.loading !== true
              ? h('div', { className: 'kbmp-dim kbmp-empty' }, KBM.live === true ? m('kb.models.empty.live') : m('kb.models.empty'))
              : null,
            rows.length === 0 && toutes.length > 0
              ? h('div', { className: 'kbmp-dim kbmp-empty', 'data-kbm': 'novide' }, m('kb.models.empty'))
              : null,
            pageRows.map((mo) => h(Row, { mo: mo, key: mo.key, down: downIdx[mo.route + '/' + mo.id] })),
            rows.length > ROWS_PAR_PAGE
              ? h('div', { className: 'kbmp-pager', 'data-kbm': 'pager' },
                  h('span', { className: 'kbmp-pageinfo', 'data-kbm': 'pageinfo' },
                    m('kb.models.page.info', { a: debut + 1, b: debut + pageRows.length, n: rows.length })),
                  h('button', {
                    type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kbm': 'page-prev',
                    'aria-label': m('kb.models.page.prev'), title: m('kb.models.page.prev'),
                    disabled: page <= 1, onClick: () => uiSet('page', page - 1),
                  }, h('span', { className: 'kbmp-chev', style: { transform: 'rotate(180deg)' } }, Ic('chevron', 14))),
                  h('span', { className: 'kbmp-pagenum', 'data-kbm': 'pagenum' }, page + ' / ' + pages),
                  h('button', {
                    type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-ghost', 'data-kbm': 'page-next',
                    'aria-label': m('kb.models.page.next'), title: m('kb.models.page.next'),
                    disabled: page >= pages, onClick: () => uiSet('page', page + 1),
                  }, h('span', { className: 'kbmp-chev' }, Ic('chevron', 14))))
              : null))
      }

      // ── the Kybernos panel: ONE block, above the native one ──────────
      // It sits in `settings.models.header`: the Settings → Models page keeps its native
      // provider list intact below, and the Kybernos catalogue
      // lives above it, in this single block (tabs, list,
      // pagination). The old duplicate — a call-to-action block at the top AND a panel
      // re-titled « Models » at the foot — is melted in here: one title.
      // ── the Kybernos Cloud card (settings.models.header) ────────────────
      // The redesign of 2026-09-21 follows the mock-up: a night-blue brand card
      // above the native rows — K logo, name, « Recommended » badge,
      // big title, pitch, three ticked gains, and on the right the white CTA
      // « Connect to Kybernos Cloud », the « or » separator, then
      // « Add your API key ». Two states:
      //   · discovered — the mock-up word for word (title « Start for free »);
      //   · connected  — the same template, but the model count is the one
      //                  that REALLY lives in settings.yaml (kybernos route), a « Connected » badge is added,
      //                  the CTA goes (the account is in the account menu), and « Recommended », « or » and
      //                  « Add your API key » go (V-28: a connected paid account has no key; a Free one keeps it).
      // The card writes NOTHING: it reads /kybernos-cloud/status (same-origin,
      // read-only) and delegates the pairing to the kybernos-cloud plugin through
      // the window event `kybernos-cloud:open`; « Add your API key » opens the page's
      // native « Add provider » flow, which stays the only path
      // to a personal key. In frozen mode (?kybernos-models=sample),
      // there is no network read: the card renders the mock-up's discovered state.
      // KB-HERO-PURE-BEGIN
      /** The plan key of the connected account (`space_plan.key`, else `user.plan`), lower case, or null when the status does not say. Pure. */
      const kbHeroPlan = (res) => {
        const o = res !== null && typeof res === 'object' ? res : {}
        const sp = o.space_plan !== null && typeof o.space_plan === 'object' ? o.space_plan.key : undefined
        if (typeof sp === 'string' && sp !== '') return sp.toLowerCase()
        const u = o.user !== null && typeof o.user === 'object' ? o.user.plan : undefined
        return typeof u === 'string' && u !== '' ? u.toLowerCase() : null
      }
      /** « Add your API key » next to Kybernos Cloud: offered while the account is not connected, and on a Free account. A connected
       *  paid account has nothing to paste (V-28). Pure. */
      const kbHeroShowKey = (connected, plan) => connected !== true || plan === 'free'
      /** The string key of the line under the name once connected: the count of models really imported, and only « Connected » while there are none
       *  (a server with no models, or the first seconds before the import: never a number that was not counted). Null while not connected. Pure. */
      const kbHeroSubKey = (connected, count) => connected !== true ? null : !(count > 0) ? 'kb.hero.connected' : count === 1 ? 'kb.hero.title.in.one' : 'kb.hero.title.in'
      // KB-HERO-PURE-END
      const kbmHeroModels = () => KBM.models.filter((mo) => mo.route === 'kybernos')
      const KybernosHero = () => {
        kbmUse()
        const mine = KBM.live === true ? kbmHeroModels() : []
        const [cloud, setCloud] = React.useState(null) // null = unknown · false = disconnected · true = connected
        const [plan, setPlan] = React.useState(null) // the account's plan key ('free', …); null when the status does not say
        const [off, setOff] = React.useState(false)
        const [busy, setBusy] = React.useState(false)
        const [failed, setFailed] = React.useState(false)
        React.useEffect(() => {
          if (KBM.live !== true) return undefined
          let mort = false
          fetch('/kybernos-cloud/status', { headers: { 'content-type': 'application/json' } })
            .then((r) => r.json())
            .then((res) => { if (mort !== true) { KBM.cloud = res !== null && typeof res === 'object' && res.connected === true; kbmNotify(); setCloud(KBM.cloud); setPlan(kbHeroPlan(res)); setOff(KBM.cloud && res.models_off === true) } })
            .catch(() => { if (mort !== true) { KBM.cloud = false; kbmNotify() } })
          return () => { mort = true }
        }, [])
        const connecte = cloud === true
        const n = mine.length
        // Off: signed in, but the app keeps none of its models (the host remembers it until sign-out).
        const flip = async () => {
          setBusy(true)
          try {
            const res = await fetch('/kybernos-cloud/models/provider', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: off }) })
            const data = await res.json()
            if (!res.ok || data?.ok !== true) throw new Error('cloud')
            setFailed(false); setOff(!off); kbMRefresh()
          } catch (e) { setFailed(true) } finally { setBusy(false) }
        }
        const ouvrirCloud = () => {
          try { window.dispatchEvent(new CustomEvent('kybernos-cloud:open')) } catch (e) { /* cloud card not mounted */ }
        }
        const ajouterCle = () => {
          // The native « Add provider » button lives in the same section, under the
          // rows: the card first switches to the Providers tab (which alone
          // shows the native UX), then clicks — a single write path.
          uiSet('tab', 'providers')
          // Found by the attribute the button carries in every language (its label is translated: in French the old text match never found it and the click opened nothing).
          const btn = document.querySelector('[data-kbm="prov-add"]')
          if (btn) btn.click()
        }
        // Mock-up A (2026-10-20): the anatomy of a provider card — logo tile, name + dot, one line under it, the action on the right — on the night blue.
        // Connected: no button (and « or add a key » on a Free account). Not connected: « Connect » and « or add a key ». The name opens the Models view
        // on its models once they exist; the card IS the « kybernos » provider (the plain card of that route is not drawn beside it).
        const voirModeles = () => { uiSet('prov', 'kybernos'); uiSet('tab', 'models') }
        const nom = connecte === true && mine.length > 0
          ? h('button', { type: 'button', className: 'kbpv-link', 'data-kbmh': 'models', title: m('kb.hero.models.tip'), onClick: voirModeles }, 'Kybernos Cloud')
          : h('span', null, 'Kybernos Cloud')
        return h('div', { className: 'kbpv-card kbmh-hero', 'data-kbmh': 'block' },
          h('span', { className: 'kbpv-logo kbmh-hero-logo', 'aria-hidden': 'true' }, 'K'),
          h('div', { className: 'kbpv-cbody' },
            h('span', { className: 'kbmh-hero-name' }, nom,
              connecte === true ? h('i', { className: 'kbmh-hero-dot', 'data-kbmh': 'badge-on', title: m('kb.hero.connected') }) : null),
            h('span', { className: 'kbmh-hero-sub', 'data-kbmh': 'title' },
              connecte === true && (off || failed) ? m(failed ? 'kb.sub.fail' : 'kb.prov.off.badge') : connecte === true
                ? (n > 0
                  ? [h('span', { key: 'sr', className: 'kbmh-hero-sr' }, m('kb.hero.connected') + '. '), m(kbHeroSubKey(connecte, n), { n })]
                  : m(kbHeroSubKey(connecte, n)))
                : [h('span', { key: 'tag', className: 'kbmh-hero-tag', 'data-kbmh': 'badge' }, m('kb.hero.badge')), ' ', m('kb.hero.title.free')])),
          // (The load error is told once, by the panel's banner right under the tab bar, which also has the Retry.)
          h('div', { className: 'kbmh-hero-side' },
            // The account itself (e-mail, plan, teams, disconnect) is in the account menu, which is where « Manage » used to lead.
            connecte === true ? h(CardSwitch, { on: !off, name: 'Kybernos Cloud', kbm: 'cloud-switch', busy, onClick: () => { void flip() } }) : h('button', {
              type: 'button', className: 'kbmh-hero-btn', 'data-kbmh': 'connect',
              title: m('kb.hero.connect.tip'), 'aria-label': m('kb.hero.connect'), onClick: ouvrirCloud,
            }, m('kb.hero.connect.short')),
            kbHeroShowKey(connecte, plan) ? h('button', {
              type: 'button', className: 'kbmh-hero-alt', 'data-kbmh': 'addkey',
              title: m('kb.hero.addkey.tip'), 'aria-label': m('kb.hero.addkey'), onClick: ajouterCle,
            }, m('kb.hero.addkey.short')) : null))
      }

      // ── the order marker of the kybernos row (provider-card seat) ──
      // The seat is rendered in EVERY provider card (also in the
      // add draft, whose route does not exist yet): only the really configured
      // kybernos row is marked. Nothing visible — the
      // row keeps its native look, the CSS does the rest.
      const RowMark = (props) => {
        const p = props || {}
        const entry = p.provider
        const id = entry !== undefined && entry !== null ? entry.provider : null
        if (id !== 'kybernos' || p.configured !== true) return null
        return h('span', { className: 'kbm-rowmark', hidden: true, 'aria-hidden': 'true' })
      }

      // ── The Providers tab: what each provider is for (Text and code, Voice, Face, Phone line, Image and video) at the top, then
      //    All / Premium / Free / Local, then one section per use. Local is the Ollama screen alone; Free opens on the Kybernos
      //    Cloud free models, then the free providers already added, then the « free with your own key » cards.
      const KB_USES = ['any', 'text', 'voice', 'face', 'line', 'media']
      const KB_TIERS = ['all', 'premium', 'free', 'local']
      // The call services' slots (kybernos-call) under each use; « calls » is the three together (the old « Your keys » tab).
      const KB_USE_SLOTS = { voice: ['listen', 'speak'], face: ['face'], line: ['line'], calls: ['listen', 'speak', 'face', 'line'] }
      // Each use tab's icon and colour (the capability colours of the Models tab), mock-up v11.
      const KB_USE_ICON = { any: ['grid', '#64748b'], text: ['code', '#4f46e5'], voice: ['mic', '#f59e0b'], face: ['smile', '#a855f7'], line: ['phone', '#16a34a'], media: ['photo', '#ec4899'] }
      /** Whether a use and a tier have something to show together. Pure. Local runs text and code only (Ollama); the call
       *  services and the image and video providers are paid keys (Premium). A choice with nothing is greyed, never hidden. */
      const kbUseTierOk = (use, tier) => {
        if (tier === 'local') return use === 'text'
        if (use === 'any' || tier === 'all') return true
        if (tier === 'free') return use === 'text'
        return true
      }
      const ProvidersView = (props) => {
        kbmUse()
        const tier = KB_TIERS.indexOf(UI.tier) >= 0 ? UI.tier : 'all'
        let use = UI.use === 'calls' || KB_USES.indexOf(UI.use) >= 0 ? UI.use : 'any'
        // Local is text and code only: the use follows it there, and comes back to All when another tier is picked.
        if (tier === 'local') use = 'text'
        else if (use !== 'calls' && !kbUseTierOk(use, tier)) use = 'any'
        const uses = h('div', { className: 'kbmp-uses', role: 'radiogroup', 'aria-label': m('kb.use.aria'), 'data-kbm': 'use' },
          KB_USES.map((k) => {
            const ok = kbUseTierOk(k, tier)
            const on = (use === 'calls' ? 'any' : use) === k
            return h('button', {
              key: k, type: 'button', role: 'radio', 'aria-checked': on ? 'true' : 'false', 'data-kbm': 'use-' + k, disabled: !ok,
              title: ok ? undefined : m(tier === 'local' ? 'kb.use.off.local' : 'kb.use.off.tier'),
              className: 'kbmp-use' + (on ? ' on' : ''), style: { '--kbmp-uc': KB_USE_ICON[k][1] },
              onClick: () => { UI.use = k; kbmNotify() },
            }, h('span', { className: 'kbmp-uico', 'aria-hidden': 'true' }, Ic(KB_USE_ICON[k][0], 14)), m('kb.use.' + k))
          }))
        const tiers = h('div', { className: 'kbmp-seg', role: 'radiogroup', 'aria-label': m('kb.tier.aria'), 'data-kbm': 'tier' },
          KB_TIERS.map((k) => {
            const u = use === 'calls' ? 'voice' : use
            const ok = u === 'any' || kbUseTierOk(u, k)
            return h('button', {
              key: k, type: 'button', role: 'radio', 'aria-checked': tier === k ? 'true' : 'false', 'data-kbm': 'tier-' + k, disabled: !ok,
              title: ok ? undefined : m('kb.tier.off'),
              className: 'kbmp-seg-btn' + (tier === k ? ' on' : ''),
              onClick: () => { if (UI.tier === 'local' && k !== 'local') UI.use = 'any'; UI.tier = k; kbmNotify() },
            }, m('kb.tier.' + k))
          }))
        const head = (key, label) => use === 'any' ? h('div', { className: 'kbmp-sech', 'data-kbm': 'sec-' + key }, label) : null
        const showText = use === 'any' || use === 'text'
        const callsUse = use === 'any' ? 'calls' : (KB_USE_SLOTS[use] !== undefined ? use : null)
        const showCalls = callsUse !== null && (tier === 'all' || tier === 'premium')
        const showMedia = (use === 'any' || use === 'media') && (tier === 'all' || tier === 'premium')
        const callsPanel = () => props.callKeys !== null
          ? h(props.callKeys.Panel, { slots: KB_USE_SLOTS[callsUse] })
          : h('div', { className: 'kbmp-note', 'data-kbm': 'keys-none' }, m('kb.keys.none'))
        return h('div', { className: 'kbmp-provs', 'data-kbm': 'providers', 'data-tier': tier, 'data-use': use },
          uses,
          h('div', { className: 'kbmp-filters' }, tiers),
          tier === 'local'
            ? h('div', { className: 'kbmp-local', 'data-kbm': 'local' },
              props.localPanel !== null ? h(props.localPanel.Panel, { embedded: true }) : h('div', { className: 'kbmp-note', 'data-kbm': 'local-none' }, m('kb.local.none')))
            : h(React.Fragment, null,
              showText ? h('section', { className: 'kbmp-sec', 'data-kbm': 'use-text' },
                head('text', m('kb.use.text')),
                tier === 'free' && props.freeModels !== null ? h('div', { className: 'kbm-free', 'data-kbm': 'free' }, h(props.freeModels.Panel, null)) : null,
                h(ProviderList, { tier })) : null,
              showCalls ? h('section', { className: 'kbmp-sec', 'data-kbm': 'use-calls' },
                head('calls', m('kb.use.calls')),
                h('div', { className: 'kbm-keys', 'data-kbm': 'keys' }, callsPanel())) : null,
              showMedia ? h('section', { className: 'kbmp-sec', 'data-kbm': 'use-media' },
                head('media', m('kb.use.media')),
                h('p', { className: 'kbmp-dim', 'data-kbm': 'media-lead' }, m('kb.media.lead'))) : null,
              !showText && !showCalls && !showMedia ? h('p', { className: 'kbmp-dim', 'data-kbm': 'use-none' }, m('kb.use.none')) : null))
      }
      const Panel = () => {
        kbmUse()
        const counts = kbmCounts()
        // The section attribute drives the display of the two contents (CSS
        // below): Providers → DSH's native UX; Models → the catalogue.
        // On unmount the attribute goes: the native rows come back.
        React.useEffect(() => {
          const rootEl = document.querySelector('[data-slot="kybernos-models-header"]')
          const sec = rootEl !== null ? rootEl.closest('[data-slot="settings.section"]') : null
          if (sec === null) return undefined
          sec.setAttribute('data-kbm-tab', UI.tab === 'providers' ? 'providers' : 'models')
          return () => { sec.removeAttribute('data-kbm-tab') }
        })
        // The Score column is read once the Models tab is up and the models are known (and again after a newer snapshot).
        React.useEffect(() => { if (UI.tab === 'models') kbMScoreListLoad(false) })
        // « Your keys »: the call services' keys, drawn by the Calls module (kybernos-call publishes window.__KB_CALL_KEYS__). A call block's
        // « Add it in Your keys » asks for this tab with a window event, or leaves the wish in sessionStorage when the page is not up yet.
        const [, keysTick] = React.useState(0)
        React.useEffect(() => {
          // The two tabs, and the wishes older links still make: « free » and « local » are the Providers tab under that filter,
          // « keys » (the call services' keys) is the Providers tab on its Voice, face and phone line part.
          const want = (t) => {
            if (t === 'models' || t === 'providers') UI.tab = t
            else if (t === 'free' || t === 'local') { UI.tab = 'providers'; UI.tier = t; UI.use = 'any' }
            else if (t === 'keys') { UI.tab = 'providers'; UI.tier = 'all'; UI.use = 'calls' }
            else return
            UI.menu = null; kbmNotify()
          }
          try { const w = window.sessionStorage.getItem('kybernos.models.tab'); if (w !== null) { window.sessionStorage.removeItem('kybernos.models.tab'); want(w) } } catch (e) { /* no storage */ }
          const onTab = (ev) => want(ev && ev.detail)
          const onKeys = () => keysTick((n) => n + 1)
          window.addEventListener('kybernos-models:tab', onTab)
          window.addEventListener('kybernos-call:keys-ready', onKeys)
          window.addEventListener('kybernos-free-llms:ready', onKeys)
          window.addEventListener('kybernos-local:ready', onKeys)
          return () => { window.removeEventListener('kybernos-models:tab', onTab); window.removeEventListener('kybernos-call:keys-ready', onKeys); window.removeEventListener('kybernos-free-llms:ready', onKeys); window.removeEventListener('kybernos-local:ready', onKeys) }
        }, [])
        // The logos of the Providers tab's drawing come from the full catalogue: drawn again once it is read.
        React.useEffect(() => kbCatLoad(() => keysTick((n) => n + 1)), [KBM.live])
        const callKeys = (() => { try { const k = window.__KB_CALL_KEYS__; return k !== null && typeof k === 'object' && typeof k.Panel === 'function' ? k : null } catch (e) { return null } })()
        // « Free models »: the Free LLMs module's panel (kybernos-free-llms publishes window.__KB_FREE_LLMS__); no tab while it is off.
        const freeModels = (() => { try { const k = window.__KB_FREE_LLMS__; return k !== null && typeof k === 'object' && typeof k.Panel === 'function' ? k : null } catch (e) { return null } })()
        // The Ollama screen (kybernos-modeles-locaux publishes its Panel in window.__KB_LOCAL__): the Local filter of the Providers tab.
        const localPanel = (() => { try { const k = window.__KB_LOCAL__; return k !== null && typeof k === 'object' && typeof k.Panel === 'function' ? k : null } catch (e) { return null } })()
        // models.dev is read in the background once the Models tab is up (the host's cached index, never the score sites).
        React.useEffect(() => {
          if (UI.tab === 'models' && KBM.live === true && KBM.loading !== true
            && kbSyncDue({ running: KBM.syncRunning, failedAt: KBM.syncFailAt }, kbSyncTodo(KBM.models).length, Date.now())) kbMSyncBackground()
        })
        React.useEffect(() => {
          const fermerMenu = () => { if (UI.menu !== null) { UI.menu = null; kbmNotify() } }
          // Escape closes the menu or the details sheet and nothing else: capturing it first, and stopping it when we
          // used it, keeps DSH from also closing Settings under the sheet.
          const touche = (ev) => {
            if (ev.key !== 'Escape') return
            if (UI.menu !== null) { UI.menu = null; kbmNotify(); ev.stopPropagation(); return }
            let ferme = false
            for (const mo of KBM.models) if (mo.open === true) { mo.open = false; ferme = true }
            if (ferme === true) { kbmNotify(); ev.stopPropagation() }
          }
          document.addEventListener('click', fermerMenu)
          document.addEventListener('keydown', touche, true)
          return () => {
            document.removeEventListener('click', fermerMenu)
            document.removeEventListener('keydown', touche, true)
          }
        }, [])
        return h('div', { className: 'kbm-root kbmp', 'data-slot': 'kybernos-models-header' },
          KBM.live === true && KBM.loading === true && skelOf() === null ? h('div', { className: 'kbmp-dim', 'data-kbm': 'loading' }, m('kb.models.loading')) : null,
          KBM.live === true && KBM.loadError !== null ? h('div', { className: 'kbm-warn', 'data-kbm': 'loaderror' },
            // The helper-not-answering sentence stands on its own; any other reason follows « Load failed: ».
            (KBM.loadError === m('kb.models.hostdown') ? '' : m('kb.models.loaderror') + sep()) + String(KBM.loadError),
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kbm': 'reload', onClick: () => { kbMLoad() } }, m('kb.models.reload'))) : null,
          // A local route that declares a model its server does not have: the engine accepts the selection and fails on the
          // provider's 404, turn after turn. Said here, with the names, and re-checkable without spending a token.
          kbMMissingDeclared().length > 0
            ? h('div', { className: 'kbm-warn', 'data-kbm': 'declared-missing' },
              m('kb.decl.missing', {
                n: String(kbMMissingDeclared().reduce((s, r) => s + r.missing.length, 0)),
                list: kbMMissingDeclared().map((r) => r.missing.join(', ') + ' (' + r.route + ')').join(' · ')
              }),
              h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kbm': 'declared-recheck', onClick: () => { kbMCheckDeclared() } }, m('kb.decl.recheck')))
            : kbMUnreachableDeclared().length > 0
              ? h('div', { className: 'kbm-note', 'data-kbm': 'declared-off' }, m('kb.decl.off', { route: kbMUnreachableDeclared().map((r) => r.route).join(', ') }))
              : null,
          KBM.live === true ? h(KbmPendingProviders, { key: 'acc-pending' }) : null,
          // Two tabs, one visible content at a time:
          //  · « Providers » shows DSH's NATIVE UX (the rows with
          //    Edit/Delete under our panel) — the data-kbm-tab attribute
          //    set on the section reveals the list and hides the catalogue;
          //  · « Models » (our creation) shows the detailed catalogue and
          //    hides the native rows, one at a time, never two lists.
          h('div', { className: 'kbmp-tabs', 'data-kbm': 'tabs' },
            h('div', { className: 'kbmp-big', role: 'tablist' },
              h('button', {
                type: 'button', role: 'tab', 'data-kbm': 'tab-providers', 'aria-selected': UI.tab === 'providers',
                className: 'kbmp-bt' + (UI.tab === 'providers' ? ' on' : ''), onClick: () => uiSet('tab', 'providers'),
              },
                h('span', { className: 'kbmp-ill kbmp-ill-prov', 'aria-hidden': 'true' },
                  kbProvRoutes().filter((r) => r !== 'kybernos').concat(['anthropic', 'deepseek', 'openrouter']).filter((r, i, all) => all.indexOf(r) === i).slice(0, 3).map((r) => h('i', { key: r }, h(LogoProv, { route: r, taille: 18 })))),
                h('span', { className: 'kbmp-bt-t' }, h('b', null, m('kb.big.providers')),
                  h('small', null, m('kb.big.providers.sub', { n: kbProvRoutes().length + kbDsCardsOf(KBM.ds, KBM.dsDir, KBM.baseRows).length })))),
              h('button', {
                type: 'button', role: 'tab', 'data-kbm': 'tab-models', 'aria-selected': UI.tab === 'models',
                className: 'kbmp-bt' + (UI.tab === 'models' ? ' on' : ''), onClick: () => uiSet('tab', 'models'),
              },
                h('span', { className: 'kbmp-ill kbmp-ill-mod', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5].map((i) => h('i', { key: i }))),
                h('span', { className: 'kbmp-bt-t' }, h('b', null, m('kb.big.models')), h('small', null, m('kb.big.models.sub', { n: KBM.models.length }))))),
            h(HealthChip, null),
            UI.tab === 'models' ? h('span', { className: 'kbmp-tabsend' },
              h(Tip, { text: m('kb.models.sub') + ' · ' + (KBM.live === true ? m('kb.models.phase.live') : m('kb.models.phase.sample')) + ' · ' + m('kb.models.mark.wire') + ' · ' + m('kb.models.mark.note') },
                h('span', { className: 'kbmp-info', 'data-kbm': 'phase', tabIndex: 0, role: 'img', 'aria-label': m('kb.models.sub') }, Ic('info', 15))),
              h('span', { className: 'kbpv-menuwrap' },
                h('button', { type: 'button', className: 'kbpv-ib', 'data-kbm': 'models-more', 'aria-haspopup': 'menu', 'aria-expanded': UI.menu === '__page' ? 'true' : 'false', 'aria-label': m('kb.pv.more.page'), title: m('kb.pv.more.page'),
                  onClick: (ev) => { ev.stopPropagation(); uiSet('menu', UI.menu === '__page' ? null : '__page') } }, Ic('more', 16)),
                UI.menu === '__page' ? h('div', { className: 'kbpv-menu kbpv-menu-head', role: 'menu', 'data-kbm': 'models-menu', onClick: (ev) => ev.stopPropagation() },
                  h('button', { type: 'button', role: 'menuitem', 'data-kbm': 'fetch', onClick: () => { UI.menu = null; for (const mo of KBM.models) kbmSync(mo.key); kbmNotify() } }, Ic('download', 14), m('kb.models.menu.sync')),
                  h('button', { type: 'button', role: 'menuitem', className: 'kbpv-danger' + (KBM.confirmRestore === true ? ' kbmp-armed' : ''), 'data-kbm': 'restore',
                    onClick: () => { kbmRestoreAll(); if (KBM.confirmRestore !== true) UI.menu = null; kbmNotify() } }, Ic('undo', 14), KBM.confirmRestore === true ? m('kb.models.restore.arm') : m('kb.models.restore')),
                  h('hr', null),
                  h('button', { type: 'button', role: 'menuitem', 'data-kbm': 'native-open', onClick: () => { UI.menu = null; kbmNotify(); kbNatOpen() } }, Ic('external', 14), m('kb.nat.open'))) : null)) : null),
          // The catalog's description, the "Live data" state, Restore defaults and Fetch used to stack four
          // bands above the search: they are now an info icon and one ⋯ menu on the tab bar.
          UI.tab === 'models' && KBM.live === true && KBM.writable === false ? h('div', { className: 'kbm-warn', 'data-kbm': 'readonly' }, m('kb.models.readonly')) : null,
          UI.tab === 'models' ? (
          KBM.restoredNote !== null && KBM.restoredNote !== undefined
            ? h('div', { className: 'kbmp-note', 'data-kbm': 'restored' }, m('kb.models.restore.note') + String(KBM.restoredNote))
            : null
          ) : null,
          // One visible content at a time: the provider list on
          // the Providers tab, the detailed catalogue on the Models tab.
          UI.tab === 'providers' ? h(ProvidersView, { freeModels, callKeys, localPanel }) : h(ListView, null)
        )
      }

      // ── panel CSS: the mock-up's layout, in the theme's tokens.
      //    The CONTROLS come from DSH's CSS above (same rules
      //    as the mock-up): here there is only the grid and the spacing.
      const CSS_PANEL = [
        '.kbm-root.kbmp{container-type:inline-size;margin:0 0 26px;padding:0 0 26px;border-bottom:.5px solid var(--dsw-alias-border-l2);display:flex;flex-direction:column;gap:14px}',
        '/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */',
        'body:not([data-ds-dark-theme]) .kbm-root.kbmp{--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}',
        '.kbmp [hidden]{display:none!important}',
        // ── panel header: subtitle + state + actions on one line ───
        '.kbm-head{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}',
        '.kbm-headleft{display:flex;align-items:center;gap:9px;flex-wrap:wrap;min-width:0}',
        '.kbm-sub{font-size:12.5px;color:var(--dsw-alias-label-tertiary);max-width:62ch}',
        // Page header (Settings template 02/10): title 18/600, subtitle 13 at 6 px, next block at 20 px.
        '.kbm-page{box-sizing:border-box;width:100%;max-width:720px}',
        // The core plugin caps every child of a Settings section at 720 px; this page, with a table and a card grid, uses the room it has.
        '[class$="_options"] [data-slot="settings.section"] .kbm-page:has(.kbm-root.kbmp){max-width:1120px}',
        '.kbm-pagehead{margin:0 0 20px}',
        '.kbm-pagehead .kbm-sub{margin:6px 0 0;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-secondary);max-width:none}',
        "[data-slot=\"settings.section\"]:has(.kbm-page){width:100%;max-width:none}",
        '.kbm-phase{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2);font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}',
        '.kbm-phase.live{border-color:var(--dsw-alias-state-business-primary);color:var(--dsw-alias-state-business-primary)}',
        '.kbm-phase.live::before{content:"";width:5px;height:5px;border-radius:999px;background:currentColor}',
        '.kbm-warn{margin-top:8px;font-size:12px;color:var(--dsw-alias-state-warn-primary)}',
        '.kbm-acts{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
        '.kbmp-armed{border-color:var(--dsw-alias-state-warn-primary)!important;color:var(--dsw-alias-state-warn-primary)}',
        // 30 px on both tabs: the Models tab adds two 30 px icon buttons at the end of the row, which made the row 2 px taller there and moved the tabs by 1 px.
        '.kbmp-tabs{position:relative;display:flex;flex-wrap:wrap;gap:8px;align-items:center;min-height:30px}',
        '.kbmp-tabs .kbm-pill{height:28px;padding:0 12px;font-size:13px;cursor:pointer}',
        // The two big illustrated tabs (mock-up v8, validated 2026-12-08): Providers and Models, the rest of the bar on their right.
        '.kbmp-big{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;flex:1 1 520px;max-width:640px}',
        '.kbmp-bt{display:flex;align-items:center;gap:14px;text-align:left;padding:10px 14px;border-radius:14px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;transition:box-shadow .15s,border-color .15s}',
        '.kbmp-bt:hover{border-color:var(--dsw-alias-border-l3)}',
        '.kbmp-bt.on{border-color:var(--dsw-alias-label-primary);box-shadow:0 0 0 1px var(--dsw-alias-label-primary)}',
        '.kbmp-bt:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
        '.kbmp-bt-t{min-width:0}.kbmp-bt-t b{display:block;font-size:16px;font-weight:600;line-height:22px}',
        '.kbmp-bt-t small{display:block;font-size:12.5px;color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-ill{position:relative;flex:none;width:52px;height:38px}',
        '.kbmp-ill-prov{display:inline-flex;align-items:center;width:auto;padding-left:0}',
        '.kbmp-ill-prov i{position:relative;width:30px;height:30px;margin-left:-7px;display:inline-flex;align-items:center;justify-content:center;border-radius:9px;border:2px solid var(--dsw-alias-bg-layer-1);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);box-sizing:border-box}',
        '.kbmp-ill-prov i:first-child{margin-left:0}.kbmp-ill-prov i:nth-child(1){z-index:3}.kbmp-ill-prov i:nth-child(2){z-index:2}',
        '.kbmp-ill-mod{display:grid;grid-template-columns:repeat(3,13px);gap:4px;align-content:center}',
        '.kbmp-ill-mod i{height:13px;border-radius:4px;background:color-mix(in srgb,var(--dsw-alias-label-primary) 14%,transparent)}',
        '.kbmp-ill-mod i:nth-child(2),.kbmp-ill-mod i:nth-child(6){background:var(--dsw-alias-state-success-primary)}',
        '.kbmp-ill-mod i:nth-child(4){background:var(--dsw-alias-state-warn-primary)}',
        '@container (max-width:560px){.kbmp-big{grid-template-columns:1fr}}',
        // The filters at the top of the Providers tab: what it is for, then All / Premium / Free / Local.
        '.kbmp-provs{display:flex;flex-direction:column;gap:4px}',
        '.kbmp-filters{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:0 0 14px}',
        // The use tabs (first level, coloured icons), then the tier seg on its own line under them (mock-up v11).
        '.kbmp-uses{display:flex;flex-wrap:wrap;gap:4px;margin:0 0 10px;padding:0 0 10px;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
        '.kbmp-use{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 12px 0 6px;border:0;border-radius:10px;background:none;cursor:pointer;font:inherit;font-size:13.5px;color:var(--dsw-alias-label-secondary)}',
        '.kbmp-use:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
        '.kbmp-use.on{background:var(--dsw-alias-label-primary);color:var(--dsw-alias-bg-base);font-weight:600}',
        '.kbmp-use:disabled,.kbmp-seg-btn:disabled{opacity:.38;cursor:not-allowed}',
        '.kbmp-use:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
        '.kbmp-uico{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:7px;color:var(--kbmp-uc);background:color-mix(in srgb,var(--kbmp-uc) 14%,transparent)}',
        '.kbmp-use.on .kbmp-uico{color:#fff;background:var(--kbmp-uc)}',
        '.kbmp-seg{display:flex;flex-wrap:wrap;gap:2px;padding:2px;border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}',
        '.kbmp-seg-btn{flex:none;height:28px;padding:0 12px;border:0;border-radius:8px;cursor:pointer;font:inherit;font-size:12.5px;white-space:nowrap;color:var(--dsw-alias-label-secondary);background:transparent}',
        '.kbpv-way{flex-wrap:nowrap}.kbpv-way .kbmp-seg-btn{flex:1;min-width:0;min-height:36px;height:auto;display:inline-flex;align-items:center;justify-content:center;gap:7px;white-space:normal}.kbpv-way .kbpv-kd{margin-left:0}.kbpv-way .kbpv-kd:not(.kbpv-kd-ok){background:var(--dsw-alias-border-l4)}',
        '.kbmp-seg-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbmp-seg-btn.on{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3);box-shadow:0 0 0 .5px var(--dsw-alias-border-l4)}',
        '.kbmp-seg-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
        '.kbmp-sec{display:flex;flex-direction:column;gap:10px;margin:0 0 18px}',
        '.kbmp-sech{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-secondary);margin:4px 0 0}',
        '.kbmp-note{font-size:12px;color:var(--dsw-alias-label-tertiary);margin-left:8px}',
        // ── « Free with your own key » (FreeKeyCard): a card of the providers grid; Add opens the provider panel (mock-up v11) ───
        '.kbpv-card.kbfk-card{cursor:pointer}',
        '.kbpv-card.kbpv-picked{border-color:var(--dsw-alias-label-primary);box-shadow:0 0 0 1px var(--dsw-alias-label-primary)}',
        '.kbpv-tag.kbfk-free{border-color:transparent;color:var(--dsw-alias-state-success-primary);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 12%,transparent)}',
        '.kbfk-nokey{font-size:12px;color:var(--dsw-alias-label-tertiary)}',
        '.kbfk-box{display:flex;flex-direction:column;gap:4px;padding:12px 14px;border-radius:12px;font-size:13px;line-height:1.5;border:.5px solid color-mix(in srgb,var(--dsw-alias-state-success-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 7%,transparent)}',
        '.kbfk-quota{color:var(--dsw-alias-label-secondary);overflow-wrap:anywhere}',
        '.kbfk-note{margin:2px 0 0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary);overflow-wrap:anywhere}',
        '.kbfk-steps{margin:6px 0 0;padding:0 0 0 18px;display:flex;flex-direction:column;gap:4px;color:var(--dsw-alias-label-primary)}',
        '.kbfk-steps a{color:var(--dsw-alias-label-primary);text-decoration:underline}',
        '.kbfk-err{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary);overflow-wrap:anywhere}',
        '.kbfk-wait{display:flex;align-items:center;gap:10px;padding:16px 14px;border:.5px dashed var(--dsw-alias-border-l3);border-radius:12px;font-size:13px;color:var(--dsw-alias-label-secondary)}',
        '.kbmp-dim{color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-pager{display:flex;align-items:center;gap:6px;padding:9px 12px;border-top:.5px solid var(--dsw-alias-border-l1)}',
        '.kbmp-pageinfo{font-size:12px;color:var(--dsw-alias-label-tertiary);margin-right:auto}',
        '.kbmp-pagenum{font-size:12px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums;min-width:44px;text-align:center}',
        '.kbmp-empty{padding:22px 12px;text-align:center;font-size:13px;color:var(--dsw-alias-label-tertiary)}',
        // ── liste des fournisseurs (onglet Providers) ────────────────────────
        /* cartes fournisseurs : grille 2 colonnes, logo + nom + compteur + voir */
        '.kbmp-logo{display:inline-flex;border-radius:5px}',
        '.kbmp-logo-chip{align-items:center;justify-content:center;border-radius:7px;background:var(--dsw-alias-bg-module-platform);color:var(--dsw-alias-label-secondary);font-weight:600;line-height:1}',
        '.kbmp-c.kbmp-cprov{flex-direction:row;align-items:center;gap:8px}',
        '.kbmp-cols .kbmp-mx,.kbmp-thead .kbmp-mx,.kbmp-sep2{display:none}',
        // Below 860 px the provider and the capability icons sit on a line of their own under the id: whole, never "ant…".
        '.kbmp-metaline{flex-wrap:wrap}',
        '.kbmp-nar{display:flex;flex:1 0 100%;align-items:center;gap:6px;min-width:0}',
        '.kbmp-nar .kbmp-mroute{max-width:none}',
        // From 860 px the table reads in columns: the provider in full, and nine fixed capability slots (a column of
        // eyes answers "which models see images?" at a glance; the header icons filter).
        '@container (min-width: 860px){.kbmp-table .kbmp-thead,.kbmp-table .kbmp-cols{grid-template-columns:minmax(0,1.9fr) minmax(0,1fr) 236px 64px 118px 56px;gap:14px;padding:0 16px}.kbmp-table .kbmp-thead .kbmp-c-prov,.kbmp-table .kbmp-cols .kbmp-cprov{display:flex}.kbmp-table .kbmp-cols .kbmp-nar{display:none}.kbmp-table .kbmp-cols .kbmp-capsl,.kbmp-table .kbmp-thead .kbmp-thl{display:none}.kbmp-table .kbmp-cols .kbmp-mx,.kbmp-table .kbmp-thead .kbmp-mx{display:grid;grid-template-columns:repeat(10,22px);justify-content:space-between;align-items:center}.kbmp-table .kbmp-cols .kbmp-cctx{text-align:right}.kbmp-table .kbmp-thead .kbmp-c-context{justify-content:flex-end}}',
        '.kbmp-provname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);font-size:13px}',
        '.kbmp-mxc{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px}',
        '.kbmp-mxoff{width:3px;height:3px;border-radius:50%;background:var(--dsw-alias-border-l4)}',
        '.kbmp-mxbtn{border:0;background:transparent;border-radius:7px;padding:0;cursor:pointer;opacity:.7}',
        '.kbmp-mxbtn:hover{opacity:1;background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbmp-mxbtn.on{opacity:1;background:var(--dsw-alias-bg-layer-3);box-shadow:0 0 0 .5px var(--dsw-alias-border-l4)}',
        '.kbmp-mxbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
        '.kbmp-thb{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:4px;white-space:nowrap}',
        '.kbmp-thb:hover,.kbmp-thb.on{color:var(--dsw-alias-label-primary)}',
        '.kbmp-thb:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:4px}',
        '.kbmp-thar{display:inline-flex;transform:rotate(90deg)}',
        '.kbmp-ovline{font-size:11px;color:var(--dsw-alias-state-warn-primary);white-space:nowrap}',
        '.kbmp-why{flex:1 0 100%;font-size:11.5px;line-height:16px;color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 62%,var(--dsw-alias-label-primary))}',
        '.kbmp-score{display:inline-flex;align-items:center;height:16px;padding:0 6px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);border:.5px solid var(--dsw-alias-border-l3);font-size:10.5px;font-weight:600;color:var(--dsw-alias-label-secondary);white-space:nowrap;font-variant-numeric:tabular-nums}',
        '.kbmp-resbar{display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px;font-size:12px;color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-grow{flex:1}',
        '.kbmp-link{border:0;background:transparent;padding:2px 4px;font-size:12px;color:var(--dsw-alias-label-secondary);text-decoration:underline;text-underline-offset:2px;cursor:pointer}',
        '.kbmp-tabsend{margin-left:auto;display:inline-flex;align-items:center;gap:4px}',
        // Model health chip (the alert of the study model), on the tab bar: small at rest, the detail in a popover. The popover is
        // anchored to the tab bar (not to the chip), so it fits at any width.
        '.kbhc{display:inline-flex}',
        '.kbhc-chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 11px;border-radius:999px;border:.5px solid var(--dsw-alias-state-warn-primary);background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 12%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:12.5px;cursor:pointer}',
        '.kbhc-chip svg{color:var(--dsw-alias-state-warn-primary);flex:none}',
        '.kbhc-chip:hover{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 20%,transparent)}',
        '.kbhc-chip:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
        '.kbhc-pop{position:absolute;z-index:25;left:0;top:calc(100% + 6px);box-sizing:border-box;width:min(430px,100%);display:flex;flex-direction:column;gap:8px;padding:12px 14px;background:var(--dsw-alias-bg-layer-3);border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.3)}',
        '.kbhc-title{font-size:13px;font-weight:600;line-height:18px;color:var(--dsw-alias-label-primary)}',
        '.kbhc-detail{font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary)}',
        '.kbhc-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px;max-height:200px;overflow:auto}',
        '.kbhc-list li{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:1px 10px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
        '.kbhc-list code{justify-self:start;max-width:100%;overflow-wrap:anywhere;font-size:11.5px;padding:1px 5px;border-radius:5px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
        '.kbhc-cause{grid-column:1;min-width:0}',
        '.kbhc-list .kbhc-btn{grid-column:2;grid-row:1 / span 2;align-self:center}',
        '.kbhc-acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:2px}',
        '.kbhc-btn{height:26px;padding:0 11px;border:.5px solid var(--dsw-alias-border-l2);border-radius:999px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;cursor:pointer}',
        '.kbhc-btn:hover:not([disabled]){background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbhc-btn[disabled]{opacity:.55;cursor:default}',
        '.kbhc-btn-quiet{border-color:transparent;color:var(--dsw-alias-label-secondary);margin-left:auto}',
        '.kbmp-info{display:inline-flex;color:var(--dsw-alias-label-tertiary);cursor:help}',
        '.kbmp-info:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:50%}',
        '.kbmp-prov-addct{margin-top:10px}',
        '[data-kb-native-nav]{display:none!important}',
        '.kbpv{display:flex;flex-direction:column;gap:10px}',
        '.kbpv-head{display:flex;align-items:center;gap:8px}',
        '.kbpv-pool-row{display:flex;align-items:center;gap:10px;padding:6px 0;border-bottom:1px solid rgba(127,127,127,.2)}',
        '.kbpv-pool-name{flex:1;min-width:0;font-weight:600}',
        '.kbpv-pool-state{font-size:12px;opacity:.75}',
        '.kbpv-pool-add{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}',
        '.kbpv-pool-add .kbpv-in{flex:1 1 160px;min-width:0}',
        '.kbpv-grow{flex:1}',
        '.kbpv-menuwrap{position:relative}',
        '.kbpv-ib{flex:none;width:30px;height:30px;display:inline-flex;align-items:center;justify-content:center;border:0;background:transparent;border-radius:50%;color:var(--dsw-alias-label-secondary);cursor:pointer;padding:0}',
        '.kbpv-ib:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
        '.kbpv-ib:disabled{opacity:.35;cursor:not-allowed}',
        '.kbpv-ib-danger:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover-danger);color:var(--dsw-alias-state-error-primary)}',
        '.kbpv-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:8px}',
        // Every card of the grid has the same height, whatever it says (owner, 2026-12-25): at most two lines for the name, one for the rest, nothing under them.
        '.kbpv-cards>.kbpv-card{height:72px;padding-block:6px}.kbpv-one{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        // border-box: min-height is the card's height, padding included (as a content box it came to 76 + 28 = 106 px, 30 px of empty air). 70 = the 46 px logo + 2 × 12 px of padding.
        '.kbpv-card{box-sizing:border-box;position:relative;display:flex;align-items:center;gap:14px;padding:12px 14px;min-height:70px;border:.5px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-2)}',
        '.kbpv-card:hover,.kbpv-card:focus-within{border-color:var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-3)}',
        '.kbpv-off{opacity:.62}',
        '.kbpv-off:hover{opacity:.92}',
        '.kbpv-logo{flex:none;display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9px;background:var(--dsw-alias-bg-layer-1)}',
        // On a card the logo is the first thing read: a 46 px tile with a 30 px drawing (the drawers' headers keep the small one).
        '.kbpv-card>.kbpv-logo{width:46px;height:46px;border-radius:12px}',
        // Scoped to the head: the Models list's rule further down (« .kbmp-search », the search takes a line of its own) has the same weight and came later, so it won, the field took the whole row and « Add provider » was squeezed onto two lines.
        '.kbpv-head .kbpv-search{flex:0 1 320px;min-width:160px}',
        '.kbpv-head>.kbm-btn{flex:none;white-space:nowrap}',
        // On a phone the search (232 px at its narrowest), « Add provider » and the page's « … » do not fit one row (12 px too wide at 390, 57 px at 360: a sideways scroll of the Settings page): the search takes a row, the two buttons the next.
        '@media (max-width:600px){.kbpv-head{flex-wrap:wrap}.kbpv-head .kbpv-search{flex:1 1 100%}}',
        '.kbpv-cbody{min-width:0;flex:1;display:flex;flex-direction:column;gap:1px}',
        '.kbpv-cbody .kbmp-free{position:relative;z-index:1;flex:none}',
        '.kbpv-nm{display:flex;align-items:center;min-width:0;font-family:ui-monospace,monospace;font-size:13px;color:var(--dsw-alias-label-primary)}',
        '.kbpv-link{all:unset;cursor:pointer;min-width:0;white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;line-height:1.3}',
        '.kbpv-link::after{content:"";position:absolute;inset:0;border-radius:14px}',
        '.kbpv-link:focus-visible::after{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}',
        '.kbpv-static{cursor:default}',
        '.kbpv-static::after{display:none}',
        '.kbpv-next{position:relative;z-index:1;font-family:inherit;cursor:pointer}',
        '.kbpv-next:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbpv-next:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
        '.kbpv-fold{display:flex;align-items:center;gap:6px;margin:12px 0 0;padding:6px 2px;border:0;background:none;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer}',
        '.kbpv-fold:hover{color:var(--dsw-alias-label-primary)}',
        '.kbpv-fold:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:6px}',
        '.kbpv-fold-chev{display:inline-flex;transition:transform .12s}.kbpv-fold-chev.open{transform:rotate(90deg)}',
        '.kbpv-fold-hint{margin:2px 0 10px;font-size:12px;color:var(--dsw-alias-label-tertiary)}',
        '.kbpv-meta{display:flex;align-items:center;min-width:0;gap:8px;white-space:nowrap;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}',
        '.kbpv-ico{position:relative;flex:none;display:inline-flex;align-items:center;gap:4px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;cursor:default;border-radius:6px}',
        '.kbpv-ico:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
        '.kbpv-ico:hover::after,.kbpv-ico:focus-visible::after{content:attr(data-tip);position:absolute;z-index:30;left:0;bottom:calc(100% + 6px);white-space:nowrap;padding:4px 8px;border-radius:8px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3);border:.5px solid var(--dsw-alias-border-l4);box-shadow:0 4px 14px rgba(0,0,0,.25);pointer-events:none}',
        '.kbpv-tag{min-width:0;overflow:hidden;text-overflow:ellipsis;font-size:11px;line-height:16px;padding:0 7px;border-radius:999px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary);white-space:nowrap}',
        '.kbpv-tag-warn{color:color-mix(in srgb,var(--dsw-alias-state-warn-label) 55%,var(--dsw-alias-label-primary));border-color:var(--dsw-alias-state-warn-primary)}',
        '.kbpv-kd{flex:none;width:7px;height:7px;border-radius:50%;margin-left:8px;background:var(--dsw-alias-state-success-primary)}',
        '.kbpv-kd-missing{background:var(--dsw-alias-state-error-primary)}',
        '.kbpv-kd-unknown{background:var(--dsw-alias-border-l4)}',
        '.kbpv-right{display:flex;flex:none;align-items:center;justify-content:flex-end}',
        // The switch is always in sight, on every card alike: it used to come on hover here and to stay on the subscriptions.
        '.kbpv-acts{display:flex;align-items:center;gap:2px;position:relative;z-index:1}',
        '.kbpv-sw{position:relative;flex:none;width:34px;height:20px;margin-inline:4px;padding:0;border:.5px solid var(--dsw-alias-border-l3);border-radius:999px;background:var(--dsw-alias-bg-layer-1);cursor:pointer;transition:background .15s}',
        '.kbpv-sw.on{background:var(--dsw-alias-brand-primary);border-color:transparent}',
        '.kbpv-sw:disabled{opacity:.45;cursor:not-allowed}',
        '.kbpv-sw:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
        '.kbpv-sw-k{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-label-secondary);transition:transform .15s,background .15s}',
        '.kbpv-sw.on .kbpv-sw-k{transform:translateX(14px);background:var(--dsw-alias-label-primary-foreground)}',
        '.kbpv-menu{position:absolute;z-index:20;right:10px;top:46px;min-width:190px;padding:4px;background:var(--dsw-alias-bg-layer-3);border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.3)}',
        '.kbpv-menu-head{right:0;top:36px}',
        '.kbpv-menu button{display:flex;align-items:center;gap:8px;width:100%;border:0;background:transparent;text-align:left;padding:7px 10px;border-radius:8px;font-size:13px;color:var(--dsw-alias-label-primary);cursor:pointer}',
        '.kbpv-menu button:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbpv-menu button:disabled{opacity:.4;cursor:not-allowed}',
        '.kbpv-menu hr{border:0;border-top:.5px solid var(--dsw-alias-border-l2);margin:4px 0}',
        '.kbpv-danger{color:var(--dsw-alias-state-error-primary)!important}',
        '.kbpv-danger-fill{background:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 78%,black);color:white;border:0}',
        '.kbpv-danger-fill:disabled{opacity:.4;cursor:not-allowed}',
        '.kbpv-note{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 8px 8px 14px;border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-state-success-primary) 14%,transparent);font-size:13px}',
        '.kbpv-fail{padding:8px 12px;border-radius:12px;border:.5px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);font-size:13px}',
        '.kbpv-hostnote{display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 14%,transparent);font-size:12px;color:var(--dsw-alias-label-secondary)}',
        '.kbpv-layer{position:fixed;inset:0;z-index:60}',
        '.kbgpu-card,.kbpv-layer[data-variant^="gpu-"]{--gpu-accent:color-mix(in srgb,color-mix(in srgb,var(--dsw-alias-state-success-primary),cyan 36%) 48%,var(--dsw-alias-label-primary));--gpu-tint:color-mix(in srgb,var(--gpu-accent) 9%,var(--dsw-alias-bg-base))}',
        '.kbpv-card.kbgpu-card{cursor:pointer;background:var(--gpu-tint);color:var(--gpu-accent);border-color:color-mix(in srgb,var(--gpu-accent) 30%,transparent)}',
        '.kbpv-card.kbgpu-card:hover{border-color:var(--gpu-accent)}.kbgpu-card .kbpv-logo{background:var(--dsw-alias-bg-base)}',
        '.kbpv-layer[data-variant="gpu-offer"] .kbpv-drawer{inset:0;margin:auto;width:min(720px,96%);height:fit-content;max-height:94%;border:.5px solid var(--dsw-alias-border-l3);border-radius:18px;overflow:hidden}',
        '.kbpv-layer[data-variant^="gpu-"] .kbpv-body>*{flex:none}.kbpv-layer[data-variant^="gpu-"] footer{align-items:center;flex-wrap:wrap}.kbpv-layer[data-variant^="gpu-"] footer>:first-child{margin-right:auto;color:var(--gpu-accent)}',
        '.kbgpu-art{position:relative;overflow:hidden;border-radius:14px;background:radial-gradient(ellipse at 86% 60%,#114c48,#08191f 76%);color:white;padding:26px 36% 26px 24px}',
        '.kbgpu-art strong{font-size:30px;line-height:1.15;letter-spacing:-.03em}.kbgpu-art p{margin:12px 0 0;color:#d0e6e5;font-size:14px;line-height:1.5}',
        '.kbgpu-stack{position:absolute;width:24%;aspect-ratio:1;right:6%;top:50%;transform:translateY(-42%);--die:color-mix(in srgb,var(--dsw-alias-state-success-primary),cyan 36%)}.kbgpu-stack i{display:grid;place-items:center;position:absolute;left:15%;width:70%;height:70%;background:#0b3738;border:1px solid color-mix(in srgb,var(--die),white 50%);box-shadow:6px 6px #09282b,7px 7px var(--die);transform:scaleY(.52) rotate(45deg)}',
        '.kbgpu-stack b{background:linear-gradient(135deg,#d2ffea,var(--die));font:900 48px/1 system-ui;color:#093e38;width:66%;height:66%;display:grid;place-items:center;transform:translate(-9%,-9%);box-shadow:6px 6px #157260}',
        '.kbgpu-benefit{display:flex;align-items:flex-start;gap:14px;font-size:14px}.kbgpu-benefit p{margin-top:4px}.kbgpu-benefit>span{display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:10px;background:var(--gpu-tint);color:var(--gpu-accent)}',
        '.kbgpu-line{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:13px}.kbgpu-line span{margin-left:auto}.kbpv-layer[data-variant="gpu-form"] .kbpv-tabs{width:100%;box-sizing:border-box}.kbpv-layer[data-variant="gpu-form"] .kbpv-tab{flex:1;padding:8px 4px}',
        '@media(max-width:540px){.kbgpu-art{padding:16px}.kbgpu-art strong{display:block;max-width:70%;min-height:62px;font-size:21px}.kbgpu-art p{font-size:13px}.kbgpu-stack{top:8px;width:min(23%,74px);transform:none}.kbgpu-stack b{font-size:22px}.kbpv-layer[data-variant^="gpu-"] :is(header,footer,.kbpv-body){padding:12px}.kbgpu-benefit{gap:9px}.kbpv-card.kbgpu-card{gap:8px;padding:10px}.kbgpu-more{font-size:11px}}',
        '.kbpv-mask{position:absolute;inset:0;background:var(--dsw-alias-bg-mask-1)}',
        '.kbpv-drawer{position:absolute;top:0;right:0;bottom:0;width:min(460px,100%);display:flex;flex-direction:column;background:var(--dsw-alias-bg-base);border-left:.5px solid var(--dsw-alias-border-l3)}',
        '.kbpv-drawer header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 20px 14px;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-dh{display:flex;align-items:center;gap:12px;min-width:0}',
        '.kbpv-dt{font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbpv-body{flex:1;overflow:auto;padding:16px 20px;display:flex;flex-direction:column;gap:16px}',
        '.kbpv-sub-card{cursor:pointer}.kbpv-sub-card>.kbpv-cbody{overflow-wrap:anywhere}',
        '.kbpv-layer[data-variant="subscription"] .kbpv-body>*{flex:none;overflow-wrap:anywhere}.kbpv-layer[data-variant="subscription"] :is(.kbpv-dt,.kbpv-sm-id,.kbpv-sm-nm){white-space:normal;overflow-wrap:anywhere}',
        '.kbpv-drawer footer{display:flex;justify-content:flex-end;gap:8px;padding:12px 20px 16px;border-top:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-fld{display:flex;flex-direction:column;gap:6px}',
        '.kbpv-fl{font-size:12px;color:var(--dsw-alias-label-secondary)}',
        '.kbpv-hint{font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary);margin:0}',
        '.kbpv-err{font-size:12px;color:var(--dsw-alias-state-error-primary)}',
        '.kbpv-in{width:100%;min-height:36px;padding:0 12px;border-radius:12px}',
        '.kbm-in-input.kbpv-in{box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}',
        '.kbm-in-input.kbpv-in:focus{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}',
        '.kbpv-mono{font-family:ui-monospace,monospace;font-size:13px}',
        '.kbpv-keyrow{display:flex;gap:6px}',
        '.kbpv-keyrow .kbpv-in{flex:1}',
        '.kbpv-adv{display:flex;align-items:center;gap:6px;width:100%;border:0;border-top:.5px solid var(--dsw-alias-border-l2);background:transparent;padding:10px 0 4px;font-size:13px;color:var(--dsw-alias-label-secondary);cursor:pointer}',
        '.kbpv-adv svg{transition:transform .15s}',
        '.kbpv-adv[aria-expanded="true"] svg{transform:rotate(90deg)}',
        '.kbpv-advbox{display:flex;flex-direction:column;gap:14px}',
        '.kbpv-mhead{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}',
        '.kbpv-mact{display:inline-flex;align-items:center;gap:14px;flex-wrap:wrap}',
        // DeepSeek catalog rows: id, name and delete on the first line, the three options under them.
        '.kbpv-dsrow{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 30px;gap:6px;align-items:center;padding-bottom:10px;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-dsopts{grid-column:1 / -1;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:6px 10px;align-items:end}',
        '.kbpv-dscap{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}',
        '.kbpv-dsimg{display:inline-flex;align-items:center;gap:6px;height:36px;font-size:12px;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}',
        '.kbpv-lnk{border:0;background:transparent;padding:2px 0;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);text-decoration:underline;text-underline-offset:2px;cursor:pointer}',
        '.kbpv-lnk:hover:not([disabled]){color:var(--dsw-alias-label-primary)}',
        '.kbpv-lnk:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px;border-radius:4px}',
        '.kbpv-lnk[disabled]{opacity:.5;cursor:default;text-decoration:none}',
        // "Fetch available models": the picker is a dialog above the drawer (kbm-mdl-root sits at z-index 1000).
        '.kbpv-fetch{width:min(520px,100%);gap:6px}',
        '.kbpv-fetch-body{display:flex;flex-direction:column;gap:12px;padding:0 24px;margin-top:0}',
        '.kbpv-fetch-desc{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}',
        '.kbpv-fetch-note{margin:0;padding:8px 10px;border-radius:10px;border:.5px solid var(--dsw-alias-state-warn-primary);font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary)}',
        '.kbpv-fetch-bar{display:flex;gap:8px;align-items:center}',
        '.kbpv-fetch-bar input{flex:1;min-width:0}',
        '.kbpv-fetch-list{list-style:none;margin:0;padding:0;max-height:min(340px,45vh);overflow:auto;border:.5px solid var(--dsw-alias-border-l2);border-radius:12px}',
        '.kbpv-fetch-list li+li{border-top:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-fetch-lab{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:2px 10px;align-items:center;padding:8px 12px;cursor:pointer}',
        '.kbpv-fetch-lab:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbpv-fetch-lab input{grid-row:1 / span 2;margin:0}',
        '.kbpv-fetch-id{grid-column:2;font-family:ui-monospace,monospace;font-size:12px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbpv-fetch-nm{grid-column:2;grid-row:2;font-size:11.5px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbpv-fetch-meta{grid-column:3;grid-row:1 / span 2;font-size:11.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}',
        '.kbpv-fetch-known{opacity:.55;cursor:default}',
        '.kbpv-fetch-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}',
        '.kbpv-fetch-act{display:inline-flex;gap:8px}',
        // The provider sheet: key status, model list with its own checkbox, custom models and their check dots.
        '.kbpv-ck{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
        '.kbpv-ck>svg{flex:none}',
        '.kbpv-ck-ok{color:var(--dsw-alias-state-success-primary)}',
        '.kbpv-ck-refused{color:var(--dsw-alias-state-error-primary)}',
        '.kbpv-ck-unreachable,.kbpv-ck-unknown{color:var(--dsw-alias-state-warn-primary)}',
        '.kbpv-spin{flex:none;width:12px;height:12px;border-radius:50%;border:2px solid var(--dsw-alias-border-l4);border-top-color:var(--dsw-alias-label-secondary);animation:kbpvSpin .8s linear infinite}',
        '@keyframes kbpvSpin{to{transform:rotate(360deg)}}',
        '@media (prefers-reduced-motion:reduce){.kbpv-spin{animation:none}}',
        '.kbpv-sm-list{list-style:none;margin:0;padding:0;max-height:min(360px,50vh);overflow:auto;border:.5px solid var(--dsw-alias-border-l2);border-radius:12px}',
        '.kbpv-sm-list li+li{border-top:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-sm{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:2px 10px;align-items:center;padding:8px 12px;cursor:pointer}',
        '.kbpv-sm:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbpv-sm .kbpv-cbx{grid-row:1 / span 2}',
        '.kbpv-sm-id{grid-column:2;font-family:ui-monospace,monospace;font-size:12px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbpv-sm-nm{grid-column:2;grid-row:2;font-size:11.5px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbpv-sm-meta{grid-column:3;grid-row:1 / span 2;font-size:11.5px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}',
        '.kbpv-cbx{appearance:none;-webkit-appearance:none;flex:none;display:inline-grid;place-content:center;width:16px;height:16px;margin:0;border-radius:5px;border:1px solid var(--dsw-alias-border-l4);background:transparent;cursor:pointer}',
        '.kbpv-cbx:checked{background:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-primary)}',
        '.kbpv-cbx:checked::after{content:"";width:8px;height:4px;margin-top:-1px;border-left:2px solid var(--dsw-alias-bg-base);border-bottom:2px solid var(--dsw-alias-bg-base);transform:rotate(-45deg)}',
        '.kbpv-cbx:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
        '.kbpv-cbx:disabled{opacity:.45;cursor:not-allowed}',
        '.kbpv-own{display:grid;grid-template-columns:8px minmax(0,1fr) 30px;gap:10px;align-items:center;padding:4px 6px 4px 14px}',
        '.kbpv-md{width:8px;height:8px;border-radius:50%;background:var(--dsw-alias-border-l4)}',
        '.kbpv-md-ok{background:var(--dsw-alias-state-success-primary)}',
        '.kbpv-md-fail{background:var(--dsw-alias-state-error-primary)}',
        '.kbpv-md-busy{background:var(--dsw-alias-state-warn-primary)}',
        '.kbpv-md-none{background:transparent}',
        '.kbpv-md-checking{background:var(--dsw-alias-label-tertiary);animation:kbpvPulse 1s ease-in-out infinite}',
        '@keyframes kbpvPulse{50%{opacity:.35}}',
        '@media (prefers-reduced-motion:reduce){.kbpv-md-checking{animation:none}}',
        '.kbpv-addrow{display:flex;gap:6px}',
        '.kbpv-addrow .kbpv-in{flex:1;min-width:0}',
        '.kbpv-mrows{display:flex;flex-direction:column;gap:8px}',
        '.kbpv-mrow{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 30px;gap:6px;align-items:center}',
        '.kbpv-zone{margin-top:4px;border:.5px solid var(--dsw-alias-border-l2);border-radius:14px}',
        '.kbpv-z{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 14px}',
        '.kbpv-z+.kbpv-z{border-top:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-z b{display:block;font-weight:500}',
        '.kbpv-z span{font-size:12px;color:var(--dsw-alias-label-tertiary)}',
        '.kbpv-tabs{display:inline-flex;align-self:flex-start;padding:3px;border-radius:12px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-tab{border:0;background:transparent;padding:6px 12px;border-radius:9px;font-size:13px;color:var(--dsw-alias-label-secondary);cursor:pointer}',
        '.kbpv-tab-on{background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);box-shadow:0 0 0 .5px var(--dsw-alias-border-l3)}',
        '.kbpv-desc{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}',
        '.kbpv-cb{position:relative}',
        '.kbpv-cb-btn{display:flex;align-items:center;gap:10px;width:100%;min-height:48px;padding:6px 12px;border-radius:14px;border:.5px solid var(--dsw-alias-border-l3);background:var(--dsw-alias-bg-layer-1);text-align:left;cursor:pointer}',
        '.kbpv-cb-btn[aria-expanded="true"]{border-color:var(--dsw-alias-border-l4)}',
        '.kbpv-cb-val{flex:1;min-width:0;display:flex;align-items:center;gap:10px}',
        '.kbpv-cb-ph{flex:1;color:var(--dsw-alias-label-tertiary);font-size:14px}',
        '.kbpv-cb-chev{display:inline-flex;transform:rotate(90deg);color:var(--dsw-alias-label-tertiary)}',
        '.kbpv-cb-pop{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:25;display:flex;flex-direction:column;overflow:hidden;background:var(--dsw-alias-bg-layer-3);border:.5px solid var(--dsw-alias-border-l4);border-radius:14px;box-shadow:0 12px 36px rgba(0,0,0,.4)}',
        '.kbpv-cb-q{display:flex;align-items:center;gap:8px;padding:0 12px;height:42px;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-cb-liste{max-height:330px;overflow:auto;padding:4px}',
        '.kbpv-cb-grp{padding:8px 10px 4px;font-size:11px;color:var(--dsw-alias-label-tertiary)}',
        '.kbpv-opt{display:flex;align-items:center;gap:10px;padding:6px 10px;border-radius:10px;cursor:pointer}',
        '.kbpv-opt-act,.kbpv-opt:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        '.kbpv-opt-deja{opacity:.5;cursor:default}',
        '.kbpv-opt-c{flex:1;min-width:0;display:flex;flex-direction:column}',
        '.kbpv-opt-n{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbpv-opt-e{font:11px/16px ui-monospace,monospace;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbpv-opt-deja .kbpv-opt-e{font-family:inherit}',
        '.kbpv-cb-none{display:block;padding:18px 12px;font-size:13px;text-align:center;color:var(--dsw-alias-label-tertiary)}',
        '.kbpv-cb-note{padding:8px 12px;font-size:11px;color:var(--dsw-alias-label-tertiary);border-top:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-pinfo{display:flex;align-items:center;gap:12px;margin-top:8px;padding:10px 12px;border-radius:14px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l2)}',
        '.kbpv-pinfo-c{min-width:0;display:flex;flex-direction:column;gap:2px}',
        '.kbpv-pinfo-n{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-weight:500}',
        '.kbpv-pinfo-h{font:12px/16px ui-monospace,monospace;color:var(--dsw-alias-label-tertiary)}',
        '.kbpv-pinfo-warn{font-family:inherit;color:var(--dsw-alias-state-warn-primary)}',
        '.kbpv-native{margin:16px 0 0;padding:14px 16px;border:.5px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-2);display:flex;flex-direction:column;gap:8px}',
        '.kbpv-native-t{font-weight:600;font-size:14px}',
        '.kbpv-native p{margin:0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}',
        '.kbpv-native-act{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}',
        '.kbpv-native-chk{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--dsw-alias-label-secondary);cursor:pointer}',
        /* disabled providers: greyed card + switch (the same pill as the Suite's) */
        '.kbmp-off-dlg{max-width:440px}',
        '.kbmp-off-dlg .kbm-mdl-body{margin-top:0}',
        '.kbmp-off-dlg-body p{margin:0 0 16px;font-size:14px;line-height:22px;color:var(--dsw-alias-label-secondary)}',
        '.kbmp-off-dlg-act{display:flex;justify-content:flex-end;gap:8px}',
        /* add-provider form */
        // ── preset picker + « free models · quota » badge (02/10) ─────
        '.kbmp-free{display:inline-flex;align-items:center;gap:4px;height:18px;padding:0 7px;border-radius:9px;font-size:10.5px;line-height:14px;font-weight:600;color:#0b7a3b;background:rgba(34,197,94,.16);white-space:nowrap}',
        '.kbmp-free-sm{height:16px;padding:0 6px;font-size:10px}',
        // The dark green ink is for the light scheme; on the dark layers it was 1.9:1 (dark green on a dark green tint).
        'body[data-ds-dark-theme] .kbmp-free{color:var(--dsw-alias-state-success-primary)}',
        // Light scheme: the capability tints are 500-level colours (emerald 2.5:1, amber 2.2:1 on white); darkened as a whole.
        'body:not([data-ds-dark-theme]) .kbmp-capi{filter:brightness(.72)}',
        '.kbmp-free-lien{color:inherit;text-decoration:none;font-weight:700;display:inline-block;padding:5px 8px;margin:-5px -8px}',
        '.kbmp-free-lien:hover{text-decoration:underline}',
        '[dir="rtl"] .kbmp-free{direction:ltr}',
        '@keyframes kbmpIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}',
        '.kbm-in-input.kbmp-form-in{flex:0 0 auto;width:100%;box-sizing:border-box;height:40px;padding:0 12px;border:.5px solid var(--dsw-alias-border-l4);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-size:14px;transition:border-color .12s,box-shadow .12s}',
        '.kbm-in-input.kbmp-form-in:hover{border-color:var(--dsw-alias-label-tertiary)}',
        '.kbm-in-input.kbmp-form-in:focus{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 18%,transparent)}',
        '.kbm-in-input.kbmp-form-in::placeholder{color:var(--dsw-alias-label-tertiary);opacity:.75}',
        '.kbm-in-input.kbmp-in-err{border-color:var(--dsw-alias-state-error-primary)}',
        '.kbmp-logo-mask{display:inline-block;flex:none;background-color:currentColor;color:var(--dsw-alias-label-primary);-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center;-webkit-mask-size:contain;mask-size:contain}',
        '.kbmp-tuile{flex:none;display:inline-flex;align-items:center;justify-content:center;border-radius:9px;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l3);box-sizing:border-box}',
        '.kbmp-tuile-init{font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary)}',
        '.kbmp-card-logo .kbmp-logo-mask{color:var(--dsw-alias-label-primary)}',
        /* logo in the model row */
        '.kbmp-mcellroute{display:inline-flex;align-items:center;gap:5px;min-width:0}',
        // ── the two tabs, one content each ─────────────────────────────
        // Providers (default): DSH's native UX — the rows under our
        // panel remain the only interface that writes key and base URL.
        // Models: our catalogue, and the native rows withdraw —
        // never two lists visible at the same time.
        '[data-slot="settings.section"][data-kbm-tab="providers"] .kbmp-listwrap{display:none}',
        '[data-slot="settings.section"][data-kbm-tab="models"] ul{display:none}',
        // ── liste Models : recherche, quatre filtres, puces, table ──────────
        '.kbmp-listwrap{display:flex;flex-direction:column;gap:10px}',
        '.kbmp-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
        // The search takes a line of its own, the filters sit under it: the same bar on every surface that lists models.
        '.kbmp-search{flex:1 1 100%;min-width:200px}',
        '.kbmp-loupe{flex:none;color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-search .kbm-in-input::-webkit-search-cancel-button{display:none}',
        // the shared input's placeholder is label-dimmed: 1.6:1 on the dark layer, 1.3:1 on white
        '.kbmp-search .kbm-in-input::placeholder,.kbm-in-input.kbpv-in::placeholder{color:var(--dsw-alias-label-secondary)}',
        '.kbmp-menus{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
        '.kbmp-menu{position:relative}',
        '.kbmp-trig{gap:5px;white-space:nowrap;padding:0 10px;font-size:12.5px}',
        '.kbmp-triglab{color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-trigval{color:var(--dsw-alias-label-secondary);font-weight:500;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbmp-trig.on{border-color:var(--dsw-alias-state-business-primary)}',
        '.kbmp-trig.on .kbmp-triglab,.kbmp-trig.on .kbmp-trigval,.kbmp-trig.on .kbmp-trigchev{color:var(--dsw-alias-state-business-primary)}',
        '.kbmp-trigchev{display:inline-flex;color:var(--dsw-alias-label-tertiary)}',
        // the icon of a filter (its own at rest, the one of the chosen value once there is one) and of each option
        '.kbmp-trigi,.kbmp-opti{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:16px;color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-opti{width:18px;height:18px}',
        '.kbmp-trig.on .kbmp-trigi.gen{color:var(--dsw-alias-state-business-primary)}',
        '.kbmp-trigi .kbmp-logo-chip,.kbmp-opti .kbmp-logo-chip{border-radius:5px}',
        '.kbmp-pop .kbm-menu-itemLabel{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.kbmp-optck{display:inline-flex;flex:none;color:var(--dsw-alias-label-primary)}',
        '.kbmp-pop .kbm-menu-item:focus-visible{outline:none;background:var(--dsw-alias-bg-layer-3)}',
        // models.dev, read in the background: a status line, not a button
        '.kbmp-syn{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-syn.warn{color:var(--dsw-alias-state-warn-primary)}',
        '.kbmp-spin{animation:kbpvSpin 1s linear infinite}',
        '@media (prefers-reduced-motion: reduce){.kbmp-spin{animation:none}}',
        // below 620 px the filters are a two-column grid (the odd one out takes the whole line) and a menu opens inside the panel
        '@container not (min-width: 620px){.kbmp-menus{display:grid;grid-template-columns:1fr 1fr;width:100%}.kbmp-menus>.kbmp-menu{min-width:0}.kbmp-menus>.kbmp-menu:nth-child(odd):last-child{grid-column:span 2}.kbmp-menus .kbmp-trig{width:100%;justify-content:flex-start;padding:0 8px;gap:4px}.kbmp-menus .kbmp-trigval{flex:1;min-width:0;max-width:none;text-align:left}.kbmp-menus .kbmp-trigchev{margin-left:auto}.kbmp-menus>.kbmp-menu:nth-child(even) .kbmp-pop{left:auto;right:0}.kbmp-pop{max-width:calc(100cqw - 24px)}}',
        '.kbmp-pop{position:absolute;top:calc(100% + 6px);left:0;z-index:60;min-width:200px;max-height:320px;overflow:auto;padding:4px;background:var(--dsw-alias-bg-layer-2);border:.5px solid var(--dsw-alias-border-l3);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.28)}',
        '.kbmp-pop .kbm-menu-item{display:flex;width:100%;align-items:center;gap:8px;padding:7px 9px;border:none;border-radius:8px;background:transparent;color:var(--dsw-alias-label-secondary);font-size:13px;text-align:left;cursor:pointer}',
        '.kbmp-pop .kbm-menu-item:hover{background:var(--dsw-alias-bg-layer-3)}',
        '.kbmp-pop .kbm-menu-selected{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3)}',
        // The panel's table lives in a 556 or 720 px column (the Settings
        // box): five columns, of which only one shares the room. The
        // model carries name + « id · route · type · price » — no empty
        // column left, no truncated name.
        '.kbmp-table{display:flex;flex-direction:column;border:.5px solid var(--dsw-alias-border-l2);border-radius:14px;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}',
        '.kbmp-thead,.kbmp-cols{display:grid;grid-template-columns:minmax(0,1fr) 52px 84px 44px;gap:8px;align-items:center;padding:0 10px}',
        '.kbmp-thead .kbmp-c-caps,.kbmp-cols .kbmp-ccaps,.kbmp-thead .kbmp-c-prov,.kbmp-cols .kbmp-cprov{display:none}',
        '@container (min-width: 620px){.kbmp-thead,.kbmp-cols{grid-template-columns:minmax(0,1fr) 88px 58px 104px 46px}.kbmp-thead .kbmp-c-caps,.kbmp-cols .kbmp-ccaps{display:flex}.kbmp-nar .kbmp-caprow{display:none}.kbmp-mtype,.kbmp-mprix,.kbmp-sep2{display:inline-flex;align-items:center;gap:4px}}',
        '.kbmp-mtype,.kbmp-mprix{display:none}',
        // The row's two actions: a 24 px zone, aligned ON the
        // same line (the rule `.kbmp-c{flex-direction:column}` would otherwise
        // win over a plain `.kbmp-cact`).
        '.kbmp-c.kbmp-cact{flex-direction:row;align-items:center;justify-content:flex-end;gap:2px;opacity:0;transition:opacity .12s}',
        '@media (hover:none){.kbmp-c.kbmp-cact{opacity:1}}',
        '@media (prefers-reduced-motion:reduce){.kbmp-c.kbmp-cact{transition:none}}',
        '.kbmp-c.kbmp-cact .kbm-btn{width:24px;height:24px;padding:0;border-radius:8px}',
        '.kbmp-thead{height:32px;border-bottom:.5px solid var(--dsw-alias-border-l2);font-size:10px;letter-spacing:.03em;color:var(--dsw-alias-label-tertiary)}',        '.kbmp-th{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.kbmp-lig{border-bottom:.5px solid var(--dsw-alias-border-l1)}',
        '.kbmp-lig:last-child{border-bottom:none}',
        '.kbmp-lig .kbmp-cols{min-height:40px;padding-top:6px;padding-bottom:6px}',
        '.kbmp-lig .kbmp-cols[data-kbm="row-open"],.kbmp-lig .kbmp-cols[data-kbm="row-open"] .kbmp-cmodel input{cursor:pointer}',
        '.kbmp-mdlname{display:flex;flex-direction:column;gap:4px;margin:0 0 14px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
        '.kbmp-mdlname input{height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}',
        '.kbmp-lig .kbmp-cols[data-kbm="row-open"]:hover{background:var(--dsw-alias-interactive-bg-hover)}',
        // The model's sheet is a panel on the right edge, full height, the list still visible on its left (mock-up v8).
        '.kbm-mdl-root.kbmp-side{justify-content:flex-end;align-items:stretch;padding:0}',
        '.kbm-mdl-root.kbmp-side .kbmp-mdl{width:min(620px,100%)!important;max-height:none!important;height:100%;border-radius:20px 0 0 20px;overflow:auto;animation:kbmp-side-in .18s ease-out}',
        '@keyframes kbmp-side-in{from{transform:translateX(24px);opacity:.4}}',
        '@media (prefers-reduced-motion:reduce){.kbm-mdl-root.kbmp-side .kbmp-mdl{animation:none}}',
        '.kbmp-lig:hover .kbmp-cols{background:var(--dsw-alias-bg-layer-3)}',
        '.kbmp-lig.open .kbmp-cols{background:var(--dsw-alias-bg-layer-3)}',
        '.kbmp-lig:hover .kbmp-cact,.kbmp-lig:focus-within .kbmp-cact,.kbmp-lig.open .kbmp-cact{opacity:1}',
        '.kbmp-c{min-width:0;display:flex;flex-direction:column;gap:2px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}',
        '.kbmp-cmodel{gap:2px}',
        '.kbmp-nameline{display:flex;align-items:center;gap:6px;min-width:0}',
        '.kbmp-cmodel .kbmp-nom{height:20px;padding:0}',
        '.kbmp-nom{flex:1 1 auto;min-width:0;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}',
        // At 556 px, the longest name in the catalogue (249 px) fitted by 1 px only:
        // under 620 px it drops to 12.5 px, and keeps its place whatever happens.
        '@container (max-width: 619px){.kbmp-nom{font-size:12.5px}}',
        // The model's context line: id (mono), route, type, price.
        '.kbmp-metaline{display:flex;align-items:center;gap:6px;min-width:0;font-size:11.5px;color:var(--dsw-alias-label-tertiary)}',
        // `field-sizing` (Chrome 123+): the field takes the width of its id
        // instead of a fixed size that cut « anthropic/claude-sonnet ».
        '.kbmp-id{flex:0 1 auto;min-width:0;max-width:100%;field-sizing:content;height:16px;line-height:16px;padding:0;font-size:11.5px!important;color:var(--dsw-alias-label-tertiary);font-family:var(--ds-font-family-code)}',
        '.kbmp-id[readonly]{cursor:default}',
        '.kbmp-msep{flex:none;color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-mroute{flex:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary);max-width:40%}',
        '.kbmp-mtype,.kbmp-mprix{flex:none;white-space:nowrap;color:var(--dsw-alias-label-tertiary)}',
        // A creation model has no context window and no per-token price: its type and the price of one unit are what tells it apart, so they stay on the line.
        '.kbmp-lig[data-kbm-kind="creation"] .kbmp-mtype,.kbmp-lig[data-kbm-kind="creation"] .kbmp-mprix,.kbmp-lig[data-kbm-kind="creation"] .kbmp-sep2{display:inline-flex;align-items:center;gap:4px}',
        '.kbmp-tyi{display:inline-flex}',
        '.kbmp-caprow{display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap}',
        '.kbmp-capi{display:inline-flex}',
        '.kbmp-plus{font-size:11px;color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-txtonly{font-size:11.5px;color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-cctx{font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.kbmp-csrc{gap:3px}',
        '.kbmp-sy{display:inline-flex;align-items:center;gap:6px;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.kbmp-point{width:6px;height:6px;border-radius:999px;background:var(--dsw-alias-label-tertiary);flex:none}',
        '.kbmp-sy.ok .kbmp-point{background:var(--dsw-alias-state-success-primary)}',
        '.kbmp-sy.wait .kbmp-point{background:var(--dsw-alias-state-business-primary)}',
        // The override is told on the name's line: it describes the model, not
        // the source, and the whole sentence (« 5 overrides · 0 applied ») did not
        // fit in the SOURCE column.
        // The overrides pill: discreet (amber border, no
        // fill) — 69 imported models almost all carry some, an
        // orange flat on every row shouted louder than the table.
        // ── the kit's tooltip: placed above the anchor, revealed on
        //    hover and on keyboard focus; the visual style comes from
        //    .kbm-tip-bubble (DSH kit), here only the place is set.
        '.kbm-tipwrap{position:relative;display:inline-flex;max-width:100%}',
        '.kbm-tip{position:absolute;bottom:calc(100% + 7px);left:50%;transform:translateX(-50%);z-index:90;pointer-events:none;opacity:0;transition:opacity 120ms ease;width:max-content;max-width:min(320px,72vw);white-space:normal;text-align:left}',
        '.kbm-tipwrap:hover .kbm-tip,.kbm-tipwrap:focus-within .kbm-tip{opacity:1}',
        '.kbmp-lig .kbm-tipwrap{line-height:0}',
        '.kbmp-avis{font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.kbmp-chev{display:inline-flex;color:var(--dsw-alias-label-tertiary);transition:transform .15s ease}',
        '.kbmp-chev.open{transform:rotate(90deg)}',
        '.kbmp-danger{color:var(--dsw-alias-state-error-primary)}',
        '.kbmp-err{margin:0 12px 8px;font-size:12px;color:var(--dsw-alias-state-error-primary)}',
        '.kbmp-err-mdl{margin:0 0 12px;padding:8px 10px;border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);font-size:13px}',
        '.kbm-ferr{margin-top:4px;font-size:12px;line-height:17px;color:var(--dsw-alias-state-error-primary)}',
        // Catalogue rows INSIDE a provider card: the model and its
        // context line are enough, the card's header says the route.
        // TWO columns (model + actions): a single one would push the
        // actions onto an implicit second row, twice as tall for nothing.
        '.kbmp-lig.compact .kbmp-cols{grid-template-columns:minmax(0,1fr) 52px;min-height:36px;padding:4px 8px}',
        '.kbmp-lig.compact .kbmp-ccaps,.kbmp-lig.compact .kbmp-cctx,.kbmp-lig.compact .kbmp-csrc{display:none}',
        '.kbmp-lig.compact .kbmp-mroute,.kbmp-lig.compact .kbmp-msep{display:none}',
        '.kbmp-lig.compact .kbmp-cact{opacity:1}',
        '.kbmp-mdl{width:min(780px,100%)!important;max-height:min(86vh,900px)}',
        '.kbmp-mdlhead{min-width:0}',
        '.kbmp-mdlsub{margin-top:3px;font-size:12px;color:var(--dsw-alias-label-tertiary);font-family:var(--ds-font-family-code)}',
        '.kbmp-x{display:inline-flex;align-items:center;justify-content:center;width:100%;height:100%;font-size:17px;line-height:1;color:var(--dsw-alias-label-tertiary)}',
        '.kbmp-mdlbody{overflow:auto}',
        '.kbm-foot{display:flex;gap:14px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--dsw-alias-label-tertiary)}',
        '.kbm-it{display:inline-flex;align-items:center;gap:6px}',
        '.kbm-foot [data-kbm="add"]{margin-left:auto}',
        '.kbm-mark{display:inline-flex}',
        '.kbm-mark.wire{color:var(--dsw-alias-state-business-primary)}',
        '.kbm-mark:not(.wire){color:var(--dsw-alias-label-tertiary)}',
        '.kbm-contract.ko{color:var(--dsw-alias-state-error-primary)}',
        '.kbmp-dot{width:7px;height:7px;border-radius:999px;flex:none;display:inline-block}',
        '.kbmp-dot.sync{background:var(--dsw-alias-state-business-primary)}',
        '.kbmp-dot.ov{background:var(--dsw-alias-state-warn-primary)}',
        // Icon-only chips: the label lives in the button's title/aria-label,
        // the pill and the link complete the state. Fixed width
        // (icon only): fourteen capabilities take one line less.
        '.kbm-chip{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:30px;min-width:34px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-secondary);font-size:12.5px;cursor:pointer}',
        '.kbm-chip:hover{border-color:var(--dsw-alias-border-l3)}',
        '.kbm-chip.on{background:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-label-primary);color:var(--dsw-alias-label-primary-inverted)}',
        '.kbm-chip .kbm-ico{display:inline-flex;align-items:center}',
        '.kbm-chip.on .kbm-mark{color:currentColor}',
        '.kbm-chip.on .kbmp-dot{box-shadow:0 0 0 1.5px var(--dsw-alias-label-primary)}',
        '.kbm-sec{display:flex;flex-direction:column;gap:9px}',
        '.kbm-seclab{display:flex;align-items:baseline;gap:8px;font-size:11px;font-weight:600;color:var(--dsw-alias-label-tertiary)}',
        '.kbm-sechint{font-size:11px;font-weight:500;letter-spacing:0;text-transform:none;margin-top:3px}',
        '.kbm-chips{display:flex;flex-wrap:wrap;gap:8px}',
        '.kbm-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:12px}',
        '.kbm-grid.wide{grid-template-columns:repeat(auto-fit,minmax(158px,1fr))}',
        // The class names are those of the Field component: do not reinvent them.
        '.kbm-field{display:flex;flex-direction:column;gap:6px;min-width:0}',
        '.kbm-fieldhead{display:flex;align-items:center;justify-content:space-between;gap:8px}',
        '.kbm-flabel{display:flex;align-items:center;gap:6px;font-size:11px;letter-spacing:.04em;color:var(--dsw-alias-label-tertiary)}',
        '.kbm-flabel label{cursor:pointer}',
        '.kbm-revert{display:inline-flex;border:none;background:transparent;color:var(--dsw-alias-state-warn-primary);cursor:pointer;padding:0}',
        '.kbm-fbody{display:flex;align-items:center;gap:6px;height:32px;padding:0 9px;border:.5px solid var(--dsw-alias-border-l4);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}',
        '.kbm-fbody:focus-within{border-color:var(--dsw-alias-state-business-primary)}',
        '.kbm-fbody:has(.kbm-finput.ov){border-color:var(--dsw-alias-state-warn-primary)}',
        '.kbm-finput{flex:1;min-width:0;border:none;outline:none;background:transparent;font-size:13px;color:var(--dsw-alias-label-primary)}',
        '.kbm-finput.ov,.kbm-fbody:has(.kbm-finput.ov) .kbm-suffix{color:var(--dsw-alias-state-warn-primary)}',
        '.kbm-fbody select.kbm-finput{cursor:pointer;appearance:none}',
        '.kbm-suffix{font-size:11px;color:var(--dsw-alias-label-tertiary);white-space:nowrap}',
        '.kbm-dtitle{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}',
        '.kbm-item{position:relative}',
        '.kbm-details{display:flex;flex-direction:column;gap:14px;padding:0 24px 4px}',
        '.kbm-dhead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}',
        '.kbm-dacts{display:flex;align-items:center;gap:14px}',
        '.kbm-link{display:inline-flex;align-items:center;gap:6px;border:none;background:transparent;color:var(--dsw-alias-label-secondary);font-size:12.5px;text-decoration:none;cursor:pointer;padding:0}',
        '.kbm-link.kbm-primary{color:var(--dsw-alias-state-business-primary)}',
        '.kbm-status{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:9px 11px;border-radius:10px;background:var(--dsw-alias-bg-layer-2)}',
        '.kbm-statusline{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:var(--dsw-alias-label-secondary)}',
        '.kbm-statusline.ok{color:var(--dsw-alias-state-success-primary)}',
        '.kbm-statusline.loading{color:var(--dsw-alias-state-business-primary)}',
        '.kbm-legend{display:inline-flex;gap:12px}',
        '.kbm-legend .kbm-it{font-size:11.5px;color:var(--dsw-alias-label-tertiary)}',
        '.kbm-secs{display:flex;flex-direction:column;gap:16px}',
        '.kbm-note{font-size:11.5px;color:var(--dsw-alias-label-tertiary);line-height:16px}',
        '.kbm-sep{height:.5px;background:var(--dsw-alias-border-l2)}',
        // ── notes externes : deux cartes de provenance, en lecture seule ─────
        '.kbm-scwrap{display:flex;flex-direction:column;gap:10px;min-width:0}',
        '.kbm-sccards{display:grid;grid-template-columns:repeat(auto-fit,minmax(248px,1fr));gap:10px}',
        '.kbm-sc{display:flex;flex-direction:column;gap:8px;padding:11px 12px;border:.5px solid var(--dsw-alias-border-l4);border-radius:10px;background:var(--dsw-alias-bg-layer-1);min-width:0}',
        '.kbm-sc-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0}',
        '.kbm-sc-src{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary);text-decoration:none}',
        '.kbm-sc-src:hover{color:var(--dsw-alias-state-business-primary)}',
        '.kbm-sc-lic{font-size:10.5px;color:var(--dsw-alias-label-tertiary);border:.5px solid var(--dsw-alias-border-l3);border-radius:6px;padding:1px 5px;white-space:nowrap}',
        '.kbm-sc-warn{font-size:10.5px;color:var(--dsw-alias-state-warn-primary);white-space:nowrap}',
        '.kbm-sc-date{font-size:10.5px;color:var(--dsw-alias-label-tertiary);margin-left:auto;white-space:nowrap}',
        '.kbm-scmeta .kbm-sc-date{margin-left:0}',
        '.kbm-sc-main{display:flex;align-items:baseline;gap:8px;min-width:0}',
        '.kbm-sc-big{font-size:24px;font-weight:600;letter-spacing:-.02em;line-height:26px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums}',
        '.kbm-sc-big.vide{color:var(--dsw-alias-label-tertiary)}',
        '.kbm-sc-biglab{font-size:11.5px;color:var(--dsw-alias-label-secondary);min-width:0}',
        '.kbm-sc-vals{display:grid;grid-template-columns:1fr;gap:2px 0;min-width:0}',
        '.kbm-sc-it{display:flex;align-items:baseline;justify-content:space-between;gap:8px;min-width:0}',
        // The label wraps instead of being cut: « Terminal-Bench 4.0 »
        // was truncated to « Terminal-Bench ... » in a ~150 px cell, and a
        // clipped benchmark name reads badly. The value itself is never cut.
        '.kbm-sc-l{font-size:11.5px;color:var(--dsw-alias-label-tertiary);min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.kbm-sc-v{font-size:11.5px;color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;flex:none}',
        '.kbm-sc-foot{font-size:11px;color:var(--dsw-alias-label-tertiary);line-height:15px}',
        '.kbm-scmeta{display:flex;align-items:center;gap:12px;flex-wrap:wrap}',
        '.kbm-sc-empty{margin:0}',
        '.kbm-wirenote{font-size:11.5px;color:var(--dsw-alias-label-tertiary)}',
        // ── « Kybernos Models » header block (the page's header seat) ──
        '.kbm-root.kbmh{margin-top:0;padding-top:0;border-top:none;gap:10px;flex-direction:column}',
        // ── the Kybernos Cloud card: the first cell of the provider grid (mock-up A, 2026-10-20) ──
        // Same anatomy as a provider card (logo tile, name + dot, a line under it, the action on the right), on a BRAND blue that does not follow the
        // theme: it reads the same in light and dark. One value per colour: #1F2A4D the night blue (#243158 hovered), #2C3A63 its border (#3A4B80
        // hovered), #FFFFFF the button and the logo tile, #EAF0FF / #B9C4DE the light texts, #34C759 the green of the connected dot.
        '.kbpv-card.kbmh-hero{background:#1F2A4D;border-color:#2C3A63;color:#EAF0FF}',
        '.kbpv-card.kbmh-hero:hover,.kbpv-card.kbmh-hero:focus-within{background:#243158;border-color:#3A4B80}',
        '.kbmh-hero>.kbmh-hero-logo{background:#FFFFFF;color:#10182B;font-size:22px;font-weight:700;line-height:1}',
        '.kbmh-hero-name{display:flex;align-items:center;gap:8px;min-width:0;font-size:14.5px;font-weight:600;color:#FFFFFF;white-space:nowrap}',
        '.kbmh-hero-name .kbpv-link{font-weight:600}',
        '.kbmh-hero-dot{flex:none;width:7px;height:7px;border-radius:50%;background:#34C759}',
        '.kbmh-hero-sub{font-size:12.5px;line-height:18px;color:#B9C4DE;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
        '.kbmh-hero-tag{display:inline-block;margin-right:4px;padding:0 6px;border-radius:999px;border:.5px solid rgba(255,255,255,.22);background:rgba(255,255,255,.08);font-size:10px;line-height:16px;color:#C7D2E8}',
        // The actions sit above the card-wide link of the name (the provider cards do the same with their own).
        '.kbmh-hero-side{position:relative;z-index:1;flex:none;display:flex;flex-direction:column;align-items:flex-end;gap:2px}',
        '.kbmh-hero-btn{display:inline-flex;align-items:center;justify-content:center;height:28px;padding:0 12px;border:none;border-radius:9px;background:#FFFFFF;color:#10182B;font-family:inherit;font-size:12.5px;font-weight:600;line-height:18px;white-space:nowrap;cursor:pointer}',
        '.kbmh-hero-btn:hover{background:#E8EDF9}',
        '.kbmh-hero-btn:focus-visible,.kbmh-hero-alt:focus-visible{outline:2px solid #FFFFFF;outline-offset:2px}',
        '.kbmh-hero-alt{all:unset;box-sizing:border-box;font-size:11px;line-height:14px;color:#B9C4DE;text-decoration:underline;text-underline-offset:2px;white-space:nowrap;cursor:pointer}',
        '.kbmh-hero-alt:hover{color:#FFFFFF}',
        '.kbmh-hero-sr{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}',
        // ── the « Kybernos Cloud » row at the head of the native list ─────────
        // The native list (ul of the ModelsSection module) is already a flex
        // column: `order:-1` lifts the marked row without touching the DOM nor
        // the DSH core. The marker is invisible; the seat's outlet renders an
        // anchor `display:contents`, so a descendant `:has()` is enough — only the
        // kybernos row carries .kbm-rowmark.
        '.kbm-rowmark{display:none!important}',
        'li:has(.kbm-rowmark){order:-1}',
        '@media (prefers-reduced-motion: no-preference){.kbmp *{transition:background-color .15s ease,border-color .15s ease,color .15s ease}}',
      ].join('\n')

      // DSH controls (kbm-*) are shared by Models and Sessions: a single <style id="kbm-controls-style"> for both.
      const kbPoseControles = () => {
        if (typeof document === 'undefined' || document.getElementById('kbm-controls-style')) return
        const st = document.createElement('style')
        st.id = 'kbm-controls-style'
        st.textContent = DSH_CONTROLS_CSS
        document.head.appendChild(st)
      }
      const CSS = CSS_PANEL


      // ── wired phase: a single place to fill (step 2) ──────────────────
      // Today `KBM.live` is false: the screen works on the frozen set and
      // writes nothing. At step 2, these three functions become the only place
      // that touches the network — the components do not change.
      //   kbMPersist : `wire` fields → `remote.settings.mutate('llm-pi-ai', …)`,
      //                annotations → POST /kybernos-models/annotations/save;
      //   kbMLoad    : fills KBM.models from `remote.llm` + `settings.describe`;
      //   kbMSyncLive: reads GET /kybernos-models/modelsdev?route=…&id=… (cached index).
      // ── The real fields: a control → a path in `llm-pi-ai` ───────
      // What the harness schema REALLY accepts per model:
      //   name: string · contextWindow: int>0 · maxTokens: int>0
      //   input: subset of ['text','image'] · reasoningEfforts: false | dict
      //   compat: ~20 switches (no control in the mock-up: outside the panel)
      // A model lives under `models[i]` (declared route: it has a `models` list)
      // or under `modelOverrides.<id>` (catalogue route). The harness REFUSES
      // `modelOverrides` next to a `models` list — hence the two paths.
      const KB_NS = 'llm-pi-ai'
      const KB_LEVELS = ['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']
      // KB-NUM-PURE-BEGIN
      // A count typed in the model sheet: "131072", "256K", "1M", "1.5M" (decimal suffixes, like the native page and the DeepSeek
      // form below), or a number; "128 000", "128,000" and "128_000" still work. Anything else, zero, a negative or an absurd size
      // (more than 100 million) gives null: the write is refused, with a message. It used to strip every non-digit, so "256K"
      // was written as 256 and "abc12" as 12. Pure.
      const KB_COUNT_MAX = 1e8
      const kbMNum = (v) => {
        if (typeof v === 'number') return Number.isFinite(v) && v > 0 && v <= KB_COUNT_MAX ? Math.round(v) : null
        let t = String(v === null || v === undefined ? '' : v).trim().replace(/[\s_]/g, '')
        if (/^\d{1,3}(,\d{3})+(\.\d+)?[km]?$/i.test(t)) t = t.replace(/,/g, '')
        const n = kbDsParseCapacity(t)
        return typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= KB_COUNT_MAX ? Math.round(n) : null
      }
      // KB-NUM-PURE-END
      const kbMFieldOf = (k) => {
        if (k === 'name') return 'name'
        if (k === 'context') return 'contextWindow'
        if (k === 'outputLimit') return 'maxTokens'
        if (k === 'textIn' || k === 'vision') return 'input'
        if (k === 'reasoning') return 'reasoningEfforts'
        return null
      }
      /** The write path, or an explicit error.
       *  The settings service does NOT traverse arrays (`path` only accepts
       *  strings and an array is not an object): for a declared route
       *  the whole `models` LIST is therefore rewritten — starting again from the
       *  USER layer, never from the resolved layer (which would materialise the
       *  schema's defaults, for example `input: []`). */
      const kbMOps = (mo, k, del, wire) => {
        const field = kbMFieldOf(k)
        if (field === null) return { error: m('kb.models.error.path') }
        if (mo.kind !== 'declared') {
          const path = ['providers', mo.route, 'modelOverrides', mo.id, field]
          return { path: path.join('/'), ops: [del === true ? { op: 'unset', path } : { op: 'set', path, value: wire }] }
        }
        if (Array.isArray(mo.userModels) !== true) return { error: m('kb.models.error.herite') }
        const index = mo.userModels.findIndex((e) => kbMOBJ(e).id === mo.id)
        if (index < 0) return { error: m('kb.models.error.herite') }
        const list = mo.userModels.map((e) => Object.assign({}, kbMOBJ(e)))
        if (del === true) delete list[index][field]
        else list[index][field] = wire
        return {
          path: 'providers.' + mo.route + '.models[' + String(index) + '].' + field,
          ops: [{ op: 'set', path: ['providers', mo.route, 'models'], value: list }],
        }
      }
      /** The wire value, or the `KB_REFUS` sentinel when translation is
       *  impossible (unknown reasoning levels) — we refuse instead of
       *  writing an invented value. */
      const KB_REFUS = Symbol('refused')
      /** The EFFECTIVE modalities of an entry that does not write `input`:
       *  the route's if it declares them, otherwise the harness default
       *  (`llm-pi-ai`: DEFAULT_INPUT = ['text']). Never guessed further. */
      const kbMInputBase = (mo) => {
        if (Array.isArray(mo.raw.input)) return mo.raw.input
        if (Array.isArray(mo.defaultInput)) return mo.defaultInput
        return ['text']
      }
      const kbMSameList = (a, b) => {
        const x = a.slice().sort().join(',')
        const y = b.slice().sort().join(',')
        return x === y
      }
      const kbMWireValue = (mo, k, v) => {
        if (k === 'name') return v === '' || v === null || v === undefined ? KB_REFUS : String(v)
        if (k === 'context' || k === 'outputLimit') {
          const n = kbMNum(v)
          return n === null ? KB_REFUS : n
        }
        if (k === 'textIn' || k === 'vision') {
          const cur = kbMInputBase(mo)
          const textOn = k === 'textIn' ? v === true : cur.indexOf('text') >= 0
          const imageOn = k === 'vision' ? v === true : cur.indexOf('image') >= 0
          const out = []
          if (textOn) out.push('text')
          if (imageOn) out.push('image')
          return out
        }
        if (k === 'reasoning') {
          if (v !== true) return false
          const levels = Array.isArray(mo.remote.reasoningLevels) ? mo.remote.reasoningLevels : []
          const dict = {}
          for (const lvl of levels) if (KB_LEVELS.indexOf(lvl) >= 0) dict[lvl] = lvl
          return Object.keys(dict).length === 0 ? KB_REFUS : dict
        }
        return KB_REFUS
      }

      const kbMApi = () => {
        const c = kbCtx
        if (c === null || c === undefined || c.remote === null || c.remote === undefined) return null
        const settings = c.remote.settings === undefined ? null : c.remote.settings
        const llm = c.remote.llm === undefined ? null : c.remote.llm
        const credentials = c.remote.credentials === undefined ? null : c.remote.credentials
        return { settings, llm, credentials }
      }
      const kbMKey = (mo) => (mo.route === '' || mo.id === '' ? null : mo.route + '/' + mo.id)

      /** The local annotations: read at load, patched field by field. */
      const kbMAnnotations = async (key, fields) => {
        const url = fields === undefined ? '/kybernos-models/annotations' : '/kybernos-models/annotations/save'
        const res = await fetch(url, fields === undefined ? { headers: { accept: 'application/json' } }
          : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key, fields }) })
        if (res.status !== 200) throw new Error('HTTP ' + String(res.status))
        const body = await res.json()
        if (body === null || body.ok !== true) throw new Error(String(body && body.error ? body.error : 'refused'))
        return body
      }

      /** The local journal (host): every write attempt leaves a
       *  line there. Best-effort: an unavailable journal never blocks a gesture. */
      const kbMJournal = async (event) => {
        try {
          await fetch('/kybernos-models/journal', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify(event),
          })
        } catch (e) { /* journal best-effort */ }
      }
      /** A service that does not answer must not leave the panel hanging:
       *  after the delay, control is handed back and the screen says so. */
      const kbMTimeout = (promise, ms) => new Promise((resolve) => {
        let done = false
        const timer = setTimeout(() => {
          if (done === true) return
          done = true
          resolve({ ok: false, error: { code: 'timeout', message: 'no answer from the settings service in ' + String(ms) + ' ms' } })
        }, ms)
        Promise.resolve(promise).then((v) => {
          if (done === true) return
          done = true
          clearTimeout(timer)
          resolve(v)
        }, (e) => {
          if (done === true) return
          done = true
          clearTimeout(timer)
          resolve({ ok: false, error: { code: 'exception', message: String(e && e.message ? e.message : e) } })
        })
      })

      /** The host contract: the list of real fields, compared with ours.
       *  If the two diverge, the panel SAYS so instead of showing a
       *  flattering count. */
      const KB_PANEL_FIELDS = ['contextWindow', 'input', 'maxTokens', 'name', 'reasoningEfforts']
      // `compat` is indeed writable by the harness (~20 switches)
      // but the mock-up exposes NO control for it: it is therefore « outside the
      // panel », listed here so that the contract stays true without lying.
      const KB_HORS_PANNEAU = ['compat']
      const kbMVerifyContract = async () => {
        const res = await fetch('/kybernos-models/status', { headers: { accept: 'application/json' } })
        const body = await res.json()
        const theirs = Array.isArray(body.wired) ? body.wired : []
        const unknown = theirs.filter((f) => KB_PANEL_FIELDS.indexOf(f) < 0 && KB_HORS_PANNEAU.indexOf(f) < 0)
        const missing = KB_PANEL_FIELDS.filter((f) => theirs.indexOf(f) < 0)
        KBM.contract = (unknown.length === 0 && missing.length === 0) ? 'ok'
          : 'ecart : ' + (unknown.length > 0 ? 'host seul ' + unknown.join(',') : '') + (missing.length > 0 ? ' panneau seul ' + missing.join(',') : '')
        KBM.hostVersion = body.version === undefined ? null : body.version
        // What the LOCAL routes declare versus what their servers really list (the check the engine does not make). Null until
        // the host's boot scan has run; `reachable: false` means « could not ask », which paints nothing.
        KBM.declared = body.declared === undefined ? null : body.declared
      }

      /** Asks every local route again, then keeps the answer. No external call, no token spent. */
      const kbMCheckDeclared = async () => {
        try {
          const res = await fetch('/kybernos-models/models/declared', {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ all: true })
          })
          const body = await res.json()
          if (body !== null && body !== undefined && body.ok === true && body.declared !== undefined) KBM.declared = body.declared
        } catch (e) { /* the panel keeps what it had */ }
        try { kbmNotify() } catch (e) { /* no renderer */ }
      }

      /** The declared models whose local server says they are absent, as `[]` of `{ route, missing }`. */
      const kbMMissingDeclared = () => {
        const d = KBM.declared
        if (d === null || d === undefined || Array.isArray(d.routes) !== true) return []
        return d.routes.filter((r) => r !== null && r !== undefined && r.reachable === true && Array.isArray(r.missing) && r.missing.length > 0)
      }
      /** True when a local server could not be asked at all: said apart, never counted as a missing model. */
      const kbMUnreachableDeclared = () => {
        const d = KBM.declared
        if (d === null || d === undefined || Array.isArray(d.routes) !== true) return []
        return d.routes.filter((r) => r !== null && r !== undefined && r.reachable !== true && r.route !== 'kybernos-gpu') // the GPU on demand is off most of the time, on purpose
      }

      /** Writing a control. Two channels, never mixed. */
      const kbMPersist = async (mo, k, v) => {
        if (mo.kind === 'creation') { mo.error = m('kb.models.error.managed'); kbmNotify(); return false }
        const api = kbMApi()
        if (api === null || api.settings === null) { mo.error = m('kb.models.error.remote'); kbmNotify(); return false }
        if (KBM.writable !== true) { mo.error = m('kb.models.error.readonly'); kbmNotify(); return false }
        try {
          if (kbmIsWired(k) !== true) {
            const key = kbMKey(mo)
            if (key === null) { mo.error = m('kb.models.error.nokey'); kbmNotify(); return false }
            const fields = {}
            fields[k] = v
            await kbMAnnotations(key, fields)
            await kbMJournal({ niveau: 'annotation', route: mo.route, id: mo.id, champ: k, valeur: v, ok: true })
            mo.error = null
            kbmNotify()
            return true
          }
          if (mo.kind === 'local') { mo.error = m('kb.models.error.local'); kbmNotify(); return false }
          let del = v === null || v === undefined
          let wire = null
          if (del !== true) {
            wire = kbMWireValue(mo, k, v)
            if (wire === KB_REFUS) { mo.error = m(k === 'context' || k === 'outputLimit' ? 'kb.models.error.number' : 'kb.models.error.wire'); mo.errorAt = { k, text: mo.error }; kbmNotify(); return false }
            // A return to the lower layer's value is written by removing the
            // key: what the harness already applies is not declared again.
            if ((k === 'textIn' || k === 'vision') && Array.isArray(mo.raw.input) !== true && kbMSameList(wire, kbMInputBase(mo)) === true) del = true
          }
          const plan = kbMOps(mo, k, del, wire)
          if (plan.error !== undefined) { mo.error = plan.error; kbmNotify(); return false }
          const ops = plan.ops
          await kbMJournal({ niveau: 'settings', route: mo.route, id: mo.id, champ: k, op: ops[0].op, chemin: plan.path, valeur: ops[0].value === undefined ? null : ops[0].value, revision: KBM.revision })
          const raw = await kbMTimeout(api.settings.mutate(KB_NS, ops, KBM.revision), 8000)
          const resp = raw === null || raw === undefined ? { ok: false, error: { code: 'empty', message: 'empty answer' } } : raw
          if (resp.ok !== true) {
            const code = resp.error && resp.error.code ? resp.error.code : 'refused'
            await kbMJournal({ niveau: 'settings', route: mo.route, id: mo.id, champ: k, ok: false, code, message: String(resp.error && resp.error.message ? resp.error.message : '') })
            if (code === 'settings/conflict') {
              mo.error = m('kb.models.error.conflict')
              setTimeout(() => { kbMLoad() }, 400)
            } else {
              mo.error = m('kb.models.error.refus') + sep() + String(resp.error && resp.error.message ? resp.error.message : code)
            }
            kbmNotify()
            return false
          }
          await kbMJournal({ niveau: 'settings', route: mo.route, id: mo.id, champ: k, ok: true, revision: resp.value && typeof resp.value.revision === 'number' ? resp.value.revision : null })
          if (resp.value !== null && resp.value !== undefined) {
            if (typeof resp.value.revision === 'number') KBM.revision = resp.value.revision
            KBM.written = (KBM.written === null ? 0 : KBM.written) + 1
          }
          mo.error = null
          kbmNotify()
          return true
        } catch (e) {
          mo.error = m('kb.models.error.reseau') + sep() + String(e && e.message ? e.message : e)
          kbmNotify()
          return false
        }
      }

      /** A reload loses nothing. The acquired states of a row — models.dev
       *  sheet, external notes, open row, refusal to show — come back
       *  on the row with the SAME KEY (`route/id`). An « Add a model » line
       *  being typed also survives: it does not come from the document, only a
       *  document can replace it. */
      const kbMReprendre = (avant, apres) => {
        const par = new Map(avant.map((mo) => [mo.key, mo]))
        for (const mo of apres) {
          const old = par.get(mo.key)
          if (old === undefined) continue
          mo.open = old.open
          mo.synced = old.synced
          mo.remote = old.remote
          if (old.stale !== undefined) mo.stale = old.stale
          if (old.scores !== undefined) mo.scores = old.scores
          if (old.scoresAt !== undefined) mo.scoresAt = old.scoresAt
          if (old.scoresFailed !== undefined) mo.scoresFailed = old.scoresFailed
          // A write refusal stays shown (the write did not happen) — except
          // the revision conflict, which this very reload has just settled.
          if (typeof old.error === 'string' && old.error !== m('kb.models.error.conflict')) mo.error = old.error
        }
        const cles = new Set(apres.map((mo) => mo.key))
        for (const b of avant) if (b.kind === 'local' && cles.has(b.key) !== true) apres.push(b)
        return apres
      }

      // KB-CREATION-PURE-BEGIN
      /** The server's creation models (pictures, videos, voices) as rows of this page. They come from `GET /kybernos-cloud/models`
       *  (`models.creation`), never from settings.yaml: DSH's chat picker lists every model of a route and these are not chat models.
       *  `kind` image | video | speech gives the page's type and the output capability that is lit; the price is that of ONE unit
       *  (an image, a second, a thousand characters). A row is read-only: the server owns it. Pure. */
      const KB_CREATION_TYPE = { image: 'image', video: 'video', speech: 'audio' }
      const kbMCreationType = (kind) => (typeof kind === 'string' && Object.prototype.hasOwnProperty.call(KB_CREATION_TYPE, kind) ? KB_CREATION_TYPE[kind] : null)
      const kbMCreationRows = (body) => {
        const ok = body !== null && typeof body === 'object' && body.connected === true && body.models !== null && typeof body.models === 'object' && Array.isArray(body.models.creation)
        const rows = []
        for (const c of ok ? body.models.creation : []) {
          if (c === null || typeof c !== 'object' || typeof c.id !== 'string' || c.id === '' || kbMCreationType(c.kind) === null) continue
          rows.push({
            route: 'kybernos', kind: 'creation', index: -1, id: c.id,
            name: typeof c.name === 'string' && c.name !== '' ? c.name : c.id,
            open: false, synced: false, remote: {}, ov: {},
            baseCtl: {
              textIn: false, vision: false, textOut: false,
              imageGen: c.kind === 'image', videoGen: c.kind === 'video', tts: c.kind === 'speech',
              type: kbMCreationType(c.kind),
              unitPrice: typeof c.usd === 'string' ? c.usd : '', unit: typeof c.unit === 'string' ? c.unit : '',
            },
          })
        }
        return rows
      }
      // KB-CREATION-PURE-END
      /** The rows above, read from the host; a plugin that is not there, a signed-out account or an older server gives none. */
      const kbMCreation = async () => {
        try {
          const res = await fetch('/kybernos-cloud/models', { headers: { accept: 'application/json' } })
          if (res.ok !== true) return []
          return kbMCreationRows(await res.json())
        } catch (e) { return [] }
      }

      /** Lecture : settings.yaml (couches value/base/user) + annotations locales. */
      // The app may open while the plugin's initial read is still in flight. Writes
      // still start their own fresh read; only the screen joins an existing one.
      let kbMLoading = null
      const kbMLoad = () => {
        const pending = kbMLoadSnapshot().finally(() => { if (kbMLoading === pending) kbMLoading = null })
        kbMLoading = pending
        return pending
      }
      const kbMLoadSnapshot = async () => {
        const api = kbMApi()
        if (api === null || api.settings === null) { KBM.loadError = m('kb.models.error.remote'); KBM.loading = false; kbmNotify(); return false }
        KBM.loading = true
        kbmNotify()
        try {
          const resp = await api.settings.describe()
          if (resp === null || resp.ok !== true) throw new Error(String(resp && resp.error ? resp.error.code || resp.error.message : 'describe'))
          KBM.writable = resp.value.writable === true
          const namespaces = Array.isArray(resp.value.namespaces) ? resp.value.namespaces : []
          // The two DeepSeek adapters live in their own namespaces; the page edits both (see KB-DS-PURE).
          KBM.ds = {}
          for (const ns of KB_DS_NS) {
            const v = namespaces.filter((n) => n.ns === ns)[0]
            if (v !== undefined) KBM.ds[ns] = { ns, user: kbMOBJ(v.user), base: kbMOBJ(v.base), value: kbMOBJ(v.value), revision: typeof v.revision === 'number' ? v.revision : null }
          }
          const view = namespaces.filter((n) => n.ns === KB_NS)[0]
          if (view === undefined) throw new Error('namespace ' + KB_NS + ' absent')
          KBM.revision = typeof view.revision === 'number' ? view.revision : null
          const valueProviders = kbMProviders(view.value)
          const userProviders = kbMProviders(view.user)
          const baseProviders = kbMProviders(view.base)
          // Private key slots must not become extra provider cards or model rows.
          const routes = Object.keys(valueProviders).filter((route) => !/-kbkey(?:[2-9]|[1-9]\d+)$/.test(route))
          KBM.userProviders = userProviders
          KBM.baseProviders = baseProviders
          const [annotations, creation, local] = await Promise.all([
            kbMAnnotations(), kbMCreation(), kbMLocal(), kbMLoadParked(), kbMLoadBase(),
            kbMLoadKeys(api, userProviders), kbMLoadDirectory(api), kbMLoadDsKey(api),
          ])
          KBM.annotations = annotations === null || annotations.models === undefined ? {} : annotations.models
          const avant = KBM.models
          const rows = []
          for (const route of routes) {
            const prof = kbMOBJ(valueProviders[route])
            const models = Array.isArray(prof.models) ? prof.models : []
            const user = kbMOBJ(userProviders[route])
            const base = kbMOBJ(baseProviders[route])
            if (models.length > 0) {
              const userModels = Array.isArray(user.models) ? user.models : []
              const baseModels = Array.isArray(base.models) ? base.models : []
              for (let i = 0; i < models.length; i += 1) {
                const m2 = kbMOBJ(models[i])
                const id = typeof m2.id === 'string' ? m2.id : ''
                const baseCtl = kbMControlsFromEntry(baseModels[i])
                const declaredInput = Array.isArray(m2.input)
                if (declaredInput !== true && baseCtl.textIn === undefined) {
                  const eff = Array.isArray(prof.defaultInput) ? prof.defaultInput : ['text']
                  baseCtl.textIn = eff.indexOf('text') >= 0
                  baseCtl.vision = eff.indexOf('image') >= 0
                  baseCtl.__inputImplicite = Array.isArray(prof.defaultInput) ? 'route' : 'defaut'
                }
                rows.push(kbmMakeModel({
                  route, kind: 'declared', index: i, id,
                  name: typeof m2.name === 'string' ? m2.name : id,
                  open: false, synced: false, remote: {},
                  defaultInput: Array.isArray(prof.defaultInput) ? prof.defaultInput : null,
                  userModels: Array.isArray(user.models) ? user.models : null,
                  raw: m2, baseCtl: baseCtl, ov: kbMControlsFromEntry(userModels[i]),
                }, route + '/' + id))
              }
            } else {
              // Catalogue route: the installed catalogue is not readable from here,
              // so the overrides already set are shown (and « Add model »
              // creates one). Nothing is invented.
              const overrides = kbMOBJ(user.modelOverrides)
              for (const id of Object.keys(overrides)) {
                rows.push(kbmMakeModel({
                  route, kind: 'catalog', index: -1, id,
                  name: id, open: false, synced: false, remote: {},
                  raw: overrides[id], baseCtl: {}, ov: kbMControlsFromEntry(overrides[id]),
                }, route + '/' + id))
              }
            }
          }
          // The local annotations (the second level) — never on top of a
          // real field: a wired control takes its value from settings.yaml.
          for (const mo of rows) {
            const key = kbMKey(mo)
            const noted = key === null ? undefined : KBM.annotations[key]
            if (noted === undefined || noted === null) continue
            for (const k of Object.keys(noted)) {
              if (kbmIsWired(k) === true) continue
              if (kbmHas(mo.ov, k)) continue
              mo.ov[k] = noted[k]
            }
          }
          // The server's pictures, videos and voices: read-only rows, never from settings.yaml (see KB-CREATION-PURE).
          for (const c of creation) rows.push(kbmMakeModel(c, c.route + '/' + c.id))
          KBM.local = local
          KBM.routes = routes
          KBM.models = kbMReprendre(avant, rows)
          KBM.loadError = null
          KBM.loading = false
          try { await kbMVerifyContract() } catch (e2) { KBM.contract = 'indisponible' }
          kbmNotify()
          kbMRefreshDone()
          return true
        } catch (e) {
          KBM.loading = false
          // The browser's own text for a refused connection or an HTML answer (« Failed to fetch », « Load failed ») is not
          // something to read: say what it means.
          const brut = String(e && e.message ? e.message : e)
          // (By the message, not the error class: a TypeError can also be a bug of ours, which must stay visible.)
          KBM.loadError = /^(failed to fetch|load failed|networkerror)|unexpected token|is not valid json/i.test(brut) ? m('kb.models.hostdown') : brut
          kbmNotify()
          kbMRefreshDone()
          return false
        }
      }

      // ── Refresh driven by DSH's invalidations ───────────────
      // The NATIVE Models page re-subscribes to the four signals below; this
      // panel read settings.yaml ONLY ONCE, when mounted. A
      // provider or a model added while the page is open therefore did not
      // show up in it — the page had to be reloaded (bug seen twice
      // on 23/09/2026: « I added mimo, but I cannot find it in
      // Models »). The same signals are listened to, writing nothing: a short delay
      // absorbs the bursts, and a read already running is replayed when it ends
      // rather than doubled.
      let kbMRefreshTimer = null
      let kbMRefreshPending = false
      // The local clients that are switched on: their models are the adapter's, not a profile of settings.yaml.
      const kbMLocal = async () => {
        try {
          const res = await fetch('/kybernos-models/subscriptions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"action":"list"}' })
          const data = await res.json()
          return data?.ok === true && Array.isArray(data.enabled) ? data.enabled : []
        } catch { return [] }
      }
      const kbMRefresh = () => {
        if (KBM.live !== true) return
        if (KBM.loading === true) { kbMRefreshPending = true; return }
        if (kbMRefreshTimer !== null) return
        kbMRefreshTimer = setTimeout(() => {
          kbMRefreshTimer = null
          if (KBM.loading === true) { kbMRefreshPending = true; return }
          kbMLoad()
        }, 300)
      }
      const kbMRefreshDone = () => {
        if (kbMRefreshPending !== true) return
        kbMRefreshPending = false
        kbMRefresh()
      }

      /** A safe object: not null, not undefined, not an array. */
      const kbMOBJ = (v) => (v === null || v === undefined || typeof v !== 'object' || Array.isArray(v) === true) ? {} : v
      const kbMProviders = (layer) => {
        const safe = kbMOBJ(layer)
        return kbMOBJ(safe.providers)
      }
      // KB-PARK-PURE-BEGIN
      /** Routes another Kybernos feature writes itself (kybernos-cloud sets `providers.kybernos` on
       *  every sync): parking one would be undone by the next sync, so it is locked instead. */
      const KB_MANAGED_ROUTES = ['kybernos', 'kybernos-gpu']
      /** Why a route cannot be disabled here: 'managed' (written by a Kybernos feature), 'profile'
       *  (not in the user layer, or the base layer declares it too: an `unset` on the user layer
       *  would just reveal the base copy), or null when it can be. Pure. */
      const kbMParkBlock = (route, userProviders, baseProviders) => {
        const own = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k)
        if (KB_MANAGED_ROUTES.indexOf(route) >= 0) return 'managed'
        const ok = own(userProviders, route) && !own(baseProviders, route) &&
          userProviders[route] !== null && typeof userProviders[route] === 'object' && !Array.isArray(userProviders[route])
        return ok ? null : 'profile'
      }
      const kbMParkable = (route, userProviders, baseProviders) => kbMParkBlock(route, userProviders, baseProviders) === null
      /** The parked entries to show: those whose slug is not active (a stale copy left by an
       *  interrupted enable is hidden, never auto-deleted). Pure. */
      const kbMParkedShown = (parked, activeRoutes) =>
        (Array.isArray(parked) ? parked : []).filter((p) => p !== null && typeof p === 'object' && typeof p.slug === 'string' && activeRoutes.indexOf(p.slug) < 0)
      // KB-PARK-PURE-END

      // KB-PARK-ACTIONS-BEGIN
      /** The engine's own directory of configurable providers: display name, "declared" (a route only
       *  configuration knows: a gateway, a self-hosted server) and a configuration diagnostic. */
      const kbMLoadDirectory = async (api) => {
        const dir = {}
        const llm = api.llm
        if (llm !== null && llm !== undefined && typeof llm.listConfigurableProviders === 'function') {
          try {
            const r = await kbMTimeout(llm.listConfigurableProviders(), 8000)
            const rows = r !== null && r !== undefined && r.ok === true && Array.isArray(r.value) ? r.value : []
            KBM.dsDir = rows.filter((e) => kbPvIsObj(e) && typeof e.provider === 'string' && KB_DS_NS.indexOf(e.settingsNs) >= 0).map((e) => ({ ns: e.settingsNs, provider: e.provider, name: typeof e.displayName === 'string' ? e.displayName : '' }))
            for (const e of rows) if (kbPvIsObj(e) && typeof e.provider === 'string' && e.settingsNs === KB_NS) dir[e.provider] = { declared: e.declared === true, name: typeof e.displayName === 'string' ? e.displayName : '', error: typeof e.error === 'string' ? e.error : '' }
          } catch (e) { /* the heuristic below takes over */ }
        }
        KBM.dir = dir
      }
      /** Which referenced credentials exist (`credentials.describe`): one call for every provider that names one. */
      const kbMLoadKeys = async (api, userProviders) => {
        const refs = []
        for (const route of Object.keys(kbMOBJ(userProviders))) {
          const prof = kbMOBJ(userProviders)[route]
          const entry = catDe(route)
          const ref = kbPvKeyRefOf(prof, entry !== null ? entry.env : null)
          if (kbPvIsObj(prof) && ref !== null && refs.indexOf(ref) < 0) refs.push(ref)
        }
        const keys = {}
        const cr = api.credentials
        if (refs.length > 0 && cr !== null && cr !== undefined && typeof cr.describe === 'function') {
          try {
            const r = await kbMTimeout(cr.describe(refs), 8000)
            const v = r !== null && r !== undefined && r.ok === true && kbPvIsObj(r.value) ? r.value : {}
            for (const ref of refs) if (kbPvIsObj(v[ref]) && typeof v[ref].configured === 'boolean') keys[ref] = v[ref].configured
          } catch (e) { /* a missing dot is better than a failed load */ }
        }
        KBM.keys = keys
      }
      /** Same-origin call to the host's provider routes. Throws the host's error code (and, when the host sends one, its
       *  detailed `code`: a refused plugin switch says which refusal, never a bare « failed »). */
      const kbMParkCall = async (path, body) => {
        const res = await fetch('/kybernos-models/providers/' + path, body === undefined
          ? { headers: { accept: 'application/json' } }
          : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        let out = null
        try { out = await res.json() } catch (e) { out = null }
        if (out === null || out.ok !== true) {
          const code = out !== null && typeof out.code === 'string' && out.code !== '' ? ' (' + out.code + ')' : ''
          throw new Error(String(out !== null && out.error ? out.error + code : 'HTTP ' + String(res.status)))
        }
        return out
      }
      const kbMLoadParked = async () => {
        try {
          const b = await kbMParkCall('parked')
          KBM.parked = Array.isArray(b.parked) ? b.parked : []
          KBM.parkHost = true
        } catch (e) { KBM.parked = []; KBM.parkHost = false }
      }
      /** One settings write; on a revision conflict reload once and retry. Returns the response. */
      const kbMMutateRetry = async (api, ops, ns = KB_NS) => {
        for (let essai = 0; essai < 2; essai += 1) {
          // Each namespace has its own revision: the models' (llm-pi-ai) or a DeepSeek adapter's.
          const rev = ns === KB_NS ? KBM.revision : (KBM.ds[ns] !== undefined ? KBM.ds[ns].revision : null)
          const raw = await kbMTimeout(api.settings.mutate(ns, ops, rev), 8000)
          const resp = raw === null || raw === undefined ? { ok: false, error: { code: 'empty', message: 'empty answer' } } : raw
          if (resp.ok === true) {
            if (resp.value && typeof resp.value.revision === 'number') { if (ns === KB_NS) KBM.revision = resp.value.revision; else if (KBM.ds[ns] !== undefined) KBM.ds[ns].revision = resp.value.revision }
            return resp
          }
          if (!(resp.error && resp.error.code === 'settings/conflict') || essai === 1) return resp
          await kbMLoad()
        }
        return { ok: false, error: { code: 'refused' } }
      }
      const kbMErrText = (resp) => String(resp && resp.error ? (resp.error.message || resp.error.code) : 'refused')

      /** Disable = park the user-layer profile on the host, THEN drop the route from the settings.
       *  The profile is saved first: if the settings write fails the copy is forgotten and nothing
       *  changed; if we crash in between, the provider is still active and the stale copy is hidden. */
      const kbMDisable = async (route) => {
        const api = kbMApi()
        if (api === null || api.settings === null || KBM.writable !== true) throw new Error(m('kb.models.error.readonly'))
        const bloc = kbMParkBlock(route, KBM.userProviders, KBM.baseProviders)
        if (bloc !== null) throw new Error(m(bloc === 'managed' ? 'kb.prov.off.managed' : 'kb.prov.off.locked'))
        const ids = KBM.models.filter((mo) => mo.route === route).map((mo) => mo.id).filter((x) => x !== '')
        const body = { slug: route, profile: KBM.userProviders[route], models: ids }
        try { await kbMParkCall('park', body) } catch (e) {
          if (!(e && e.message === 'already-parked')) throw e
          // The provider is active in the settings, which is the truth: replace the stale copy.
          await kbMParkCall('forget', { slug: route })
          await kbMParkCall('park', body)
        }
        const resp = await kbMMutateRetry(api, [{ op: 'unset', path: ['providers', route] }])
        await kbMJournal({ niveau: 'settings', route, champ: 'provider', op: 'unset', chemin: ['providers', route], ok: resp.ok === true })
        if (resp.ok !== true) {
          try { await kbMParkCall('forget', { slug: route }) } catch (e) { /* the copy stays hidden while the route is active */ }
          throw new Error(kbMErrText(resp))
        }
        // The provider's companions (its custom models) are switched off with it.
        for (const c of kbCompanionsOf(route, KBM.routes)) { try { await kbMDisable(c) } catch (e) { /* it stays on: the provider is off */ } }
        await kbMLoad()
      }
      /** Enable = write the saved profile back, THEN forget the copy (never the other way round). */
      const kbMEnable = async (slug) => {
        const api = kbMApi()
        if (api === null || api.settings === null || KBM.writable !== true) throw new Error(m('kb.models.error.readonly'))
        const taken = await kbMParkCall('take', { slug })
        if (KBM.routes.indexOf(slug) < 0) {
          const resp = await kbMMutateRetry(api, [{ op: 'set', path: ['providers', slug], value: taken.profile }])
          await kbMJournal({ niveau: 'settings', route: slug, champ: 'provider', op: 'set', chemin: ['providers', slug], ok: resp.ok === true })
          if (resp.ok !== true) throw new Error(kbMErrText(resp))
        }
        await kbMParkCall('forget', { slug })
        await kbMLoad()
        // ...and so are the companions that were switched off with it.
        for (const pk of KBM.parked.filter((x) => kbCompanionOf(x.slug, [slug]) !== null)) { try { await kbMEnable(pk.slug) } catch (e) { /* stays off */ } }
      }
      // KB-PARK-ACTIONS-END

      // KB-HEALTH-PURE-BEGIN
      // ── Model health chip ──
      // kybernos-sessions probes the configured models and publishes the verdict on a small public contract
      // (`window.__kybernosHealth` and a `kybernos-health` event on `window`); this page only DRAWS it, on the tab
      // bar. The rules below are pure so the tests can run them as written.
      const KB_HEALTH_CAUSES = ['key', 'gone', 'refused', 'text', 'silent', 'other']
      /** What `get()` returned, checked: a view with at least one failing model, or null (nothing to say). Anything
       *  unexpected reads as null — the chip must never throw into the page. Pure. */
      const kbHealthView = (raw) => {
        if (raw === null || typeof raw !== 'object' || !Array.isArray(raw.alertes)) return null
        const alertes = []
        for (const a of raw.alertes) {
          if (a === null || typeof a !== 'object' || typeof a.cle !== 'string' || a.cle === '') continue
          const cut = a.cle.indexOf('/')
          alertes.push({
            cle: a.cle,
            route: typeof a.route === 'string' && a.route !== '' ? a.route : (cut < 0 ? a.cle : a.cle.slice(0, cut)),
            cause: KB_HEALTH_CAUSES.indexOf(a.cause) >= 0 ? a.cause : 'other',
            code: typeof a.code === 'string' ? a.code.slice(0, 40) : ''
          })
        }
        if (alertes.length === 0) return null
        const total = Number(raw.total)
        return { alertes, total: total >= alertes.length ? total : alertes.length, tousEnEchec: raw.tousEnEchec === true, checking: raw.checking === true }
      }
      /** [{ cause, n }] in the fixed order above (the actionable key problems first); causes nobody has are left out. Pure. */
      const kbHealthCauses = (alertes) => KB_HEALTH_CAUSES.map((c) => ({ cause: c, n: alertes.filter((a) => a.cause === c).length })).filter((c) => c.n > 0)
      /** The rows to list: at most `max`, key problems first, then by key; `more` counts the rest. Pure. */
      const kbHealthRows = (alertes, max) => {
        const sorted = alertes.slice().sort((a, b) => (KB_HEALTH_CAUSES.indexOf(a.cause) - KB_HEALTH_CAUSES.indexOf(b.cause)) || (a.cle < b.cle ? -1 : (a.cle > b.cle ? 1 : 0)))
        return { rows: sorted.slice(0, max), more: Math.max(0, sorted.length - max) }
      }
      /** The failing models as a lookup by "route/id" (what the Models tab filters on). Pure. */
      const kbHealthDown = (vue) => {
        const out = {}
        if (vue !== null) for (const a of vue.alertes) out[a.cle] = true
        return out
      }
      /** The failing models as a lookup by "route/id" to what is known about them (the page words the cause on the row). Pure. */
      const kbHealthIndex = (vue) => {
        const out = {}
        if (vue !== null) for (const a of vue.alertes) out[a.cle] = a
        return out
      }
      /** Is this model free to call? The Free LLMs route, an id that says so, or a provider known for a free quota. Pure. */
      const kbHealthFree = (route, id, freeRoutes) => /(:free|-free)$/i.test(String(id)) || (Array.isArray(freeRoutes) && freeRoutes.indexOf(route) >= 0)
      /** The sentence (a key under kb.health.why.*) that says WHY a model is not answering, for the person to act on: a key problem is
       *  « not in your Kybernos plan » for a Kybernos Cloud model, « may no longer be free » for a free one, « the key is refused » for the
       *  rest (V-29). Pure. */
      const kbHealthWhy = (alerte, free) => {
        if (alerte.cause === 'key') return alerte.route === 'kybernos' ? 'kb.health.why.cloud' : (free === true ? 'kb.health.why.free' : 'kb.health.why.key')
        return 'kb.health.why.' + alerte.cause
      }
      // KB-HEALTH-PURE-END
      /** The published view, or null: no bundle, no study model, nothing failing, or the hour of silence is running. */
      const kbHealthGet = () => {
        try {
          const bus = window.__kybernosHealth
          return bus !== null && bus !== undefined && typeof bus.get === 'function' ? kbHealthView(bus.get()) : null
        } catch (e) { return null }
      }
      const kbHealthCall = (name) => {
        try {
          const bus = window.__kybernosHealth
          if (bus !== null && bus !== undefined && typeof bus[name] === 'function') bus[name]()
        } catch (e) { /* the chip is a convenience: a dead bus changes nothing else */ }
      }
      const HealthChip = () => {
        kbmUse()
        const [, tick] = React.useState(0)
        React.useEffect(() => {
          // The whole panel re-reads the verdict: the Models tab folds the failing models away, it must hear of a new one too.
          const on = () => { tick((n) => n + 1); kbmNotify() }
          window.addEventListener('kybernos-health', on)
          return () => window.removeEventListener('kybernos-health', on)
        }, [])
        const vue = kbHealthGet()
        if (vue === null) return null
        const open = UI.menu === '__health'
        const n = vue.alertes.length
        const all = vue.tousEnEchec === true
        const label = all ? m('kb.health.chip.all') : (n === 1 ? m('kb.health.chip.one') : m('kb.health.chip.many', { n }))
        const lines = kbHealthRows(vue.alertes, 6)
        const showThem = () => { UI.menu = null; UI.tab = 'models'; UI.q = ''; UI.prov = 'all'; UI.type = 'all'; UI.caps = {}; UI.statut = 'down'; UI.page = 1; UI.showDown = true; kbmNotify() }
        const hide = () => { kbHealthCall('hide'); UI.menu = null; if (UI.statut === 'down') UI.statut = 'any'; kbmNotify() }
        const fixKey = (route) => { UI.menu = null; UI.tab = 'providers'; UI.edit = route; kbmNotify() }
        return h('span', { className: 'kbhc', 'data-kbm': 'health' },
          h('button', {
            type: 'button', className: 'kbhc-chip', 'data-kbm': 'health-chip', 'aria-haspopup': 'dialog', 'aria-expanded': open ? 'true' : 'false',
            'aria-label': m('kb.health.aria') + ' — ' + label, title: m('kb.health.aria'),
            onClick: (ev) => { ev.stopPropagation(); uiSet('menu', open ? null : '__health') },
          }, Ic('alert', 14), label),
          open ? h('div', { className: 'kbhc-pop', role: 'dialog', 'aria-label': m('kb.health.aria'), 'data-kbm': 'health-pop', onClick: (ev) => ev.stopPropagation() },
            h('div', { className: 'kbhc-title' }, all ? m('kb.health.title.all') : (n === 1 ? m('kb.health.title.one', { total: vue.total }) : m('kb.health.title.many', { n, total: vue.total }))),
            all
              ? h('div', { className: 'kbhc-detail', 'data-kbm': 'health-all' }, m('kb.health.all.detail', { total: vue.total }))
              : [
                h('div', { key: 'c', className: 'kbhc-detail', 'data-kbm': 'health-causes' }, kbHealthCauses(vue.alertes).map((c) => String(c.n) + ' ' + m('kb.health.cause.' + c.cause)).join(' · ')),
                h('ul', { key: 'l', className: 'kbhc-list', 'data-kbm': 'health-list' },
                  lines.rows.map((a) => h('li', { key: a.cle, 'data-kbm': 'health-row', 'data-kbm-key': a.cle },
                    h('code', { title: a.cle }, a.cle),
                    h('span', { className: 'kbhc-cause', 'data-kbm': 'health-why', title: a.code }, m(kbHealthWhy(a, kbHealthFree(a.route, a.cle.slice(a.route.length + 1), Object.keys(FREE_LINKS))))),
                    a.cause === 'key' ? h('button', { type: 'button', className: 'kbhc-btn', 'data-kbm': 'health-fix', title: m('kb.health.fixkey.t', { slug: a.route }), onClick: () => fixKey(a.route) }, m('kb.health.fixkey')) : null)),
                  lines.more > 0 ? h('li', { key: 'more', className: 'kbhc-detail' }, m('kb.health.more', { n: lines.more })) : null),
                h('div', { key: 'i', className: 'kbhc-detail' }, m('kb.health.impact'))],
            h('div', { className: 'kbhc-acts' },
              h('button', { type: 'button', className: 'kbhc-btn', 'data-kbm': 'health-recheck', disabled: vue.checking === true, onClick: () => kbHealthCall('recheck') }, vue.checking === true ? m('kb.health.checking') : m('kb.health.recheck')),
              h('button', { type: 'button', className: 'kbhc-btn', 'data-kbm': 'health-show', onClick: showThem }, m('kb.health.show', { n })),
              h('button', { type: 'button', className: 'kbhc-btn kbhc-btn-quiet', 'data-kbm': 'health-hide', onClick: hide }, m('kb.health.hide')))) : null)
      }

      // KB-NATIVE-PURE-BEGIN
      // ── DSH's own Models page: hidden while this page owns the job, one click away ──
      // The native page and this one read and write the SAME settings namespace and listen to
      // the same invalidations, so they stay in sync by construction. The engine offers no way
      // to unregister another plugin's Settings section, so the native menu entry is hidden in
      // the DOM, only while this plugin is active and healthy, and the page stays reachable
      // (`kbNatOpen`). Its label is read from DSH's own locale (`settings.models` / `nav`).
      const KB_NAT_PREF = 'kb.models.hideNative'
      /** Which cells of a menu to hide: the one carrying the native label, only in a list that
       *  also carries our own label (so an unrelated "Models" button is never touched). Pure. */
      const kbNatPick = (groups, nativeLabel, ownLabel) => {
        const out = []
        if (typeof nativeLabel !== 'string' || nativeLabel === '' || nativeLabel === ownLabel) return out
        for (let g = 0; g < groups.length; g += 1) {
          const texts = groups[g].map((c) => String(c).trim())
          if (texts.length < 3 || texts.indexOf(ownLabel) < 0) continue
          const i = texts.indexOf(nativeLabel)
          if (i >= 0) out.push({ group: g, index: i })
        }
        return out
      }
      /** Whether the native cell is hidden when nothing is stored. `true` since this page does everything the native one
       *  does (providers, the models tab, "Fetch available models", both DeepSeek adapters); the native page stays one click
       *  away (⋯ menu, and the note on the native page itself). */
      const KB_NAT_DEFAULT_HIDDEN = true
      /** The stored choice wins ('1' hide, '0' show); with none, the default above. Pure. */
      const kbNatHidden = (stored, dflt) => (stored === '1' ? true : (stored === '0' ? false : dflt === true))
      // KB-NATIVE-PURE-END
      let kbNatOwner = false
      const kbNatPrefGet = () => { try { return kbNatHidden(window.localStorage.getItem(KB_NAT_PREF), KB_NAT_DEFAULT_HIDDEN) } catch (e) { return KB_NAT_DEFAULT_HIDDEN } }
      const kbNatPrefSet = (hide) => { try { window.localStorage.setItem(KB_NAT_PREF, hide === true ? '1' : '0') } catch (e) { /* per-viewer convenience */ } }
      const kbNatLabel = () => {
        try {
          const loc = kbCtx !== null && kbCtx !== undefined && typeof kbCtx.get === 'function' ? kbCtx.get('locale') : null
          if (loc === null || loc === undefined || typeof loc.bind !== 'function') return null
          const v = loc.bind('settings.models')('nav')
          return typeof v === 'string' && v !== '' && v !== 'nav' ? v : null
        } catch (e) { return null }
      }
      /** The menu cells grouped by parent, with the native label and ours resolved. */
      const kbNatScan = () => {
        const nat = kbNatLabel()
        const own = m('kb.models.surface.entry')
        const parents = new Map()
        for (const b of Array.from(document.querySelectorAll('button'))) {
          const p = b.parentElement
          if (p === null) continue
          if (!parents.has(p)) parents.set(p, [])
          parents.get(p).push(b)
        }
        const lists = Array.from(parents.values())
        const picks = kbNatPick(lists.map((l) => l.map((b) => b.innerText || '')), nat, own)
        return { cells: picks.map((p) => lists[p.group][p.index]), own, lists }
      }
      const kbNatApply = () => {
        try {
          const hide = kbNatOwner === true && kbNatPrefGet() === true
          for (const el of Array.from(document.querySelectorAll('[data-kb-native-nav]'))) if (!hide) el.removeAttribute('data-kb-native-nav')
          if (hide !== true) return
          for (const el of kbNatScan().cells) if (!el.hasAttribute('data-kb-native-nav')) el.setAttribute('data-kb-native-nav', '1')
        } catch (e) { /* a cosmetic guard never breaks the page */ }
      }
      /** Open DSH's native page: its menu cell may be hidden, a programmatic click still works. */
      const kbNatOpen = () => {
        try {
          const cell = kbNatScan().cells[0] || document.querySelector('[data-kb-native-nav]')
          if (cell === undefined || cell === null) return false
          cell.click()
          return true
        } catch (e) { return false }
      }
      const kbNatOpenOurs = () => {
        try {
          const own = m('kb.models.surface.entry')
          const cell = Array.from(document.querySelectorAll('button')).find((b) => (b.innerText || '').trim() === own && b.parentElement !== null && b.parentElement.querySelectorAll('button').length >= 3)
          if (cell === undefined) return false
          cell.click()
          return true
        } catch (e) { return false }
      }
      /** The note shown under DSH's native page (its `settings.models.footer` seat). */
      const NativeNote = () => {
        kbmUse()
        const [hide, setHide] = React.useState(kbNatPrefGet())
        if (kbNatOwner !== true) return null
        return h('div', { className: 'kbpv-native', 'data-kbm': 'native-note', role: 'note' },
          h('div', { className: 'kbpv-native-t' }, m('kb.nat.note.t')),
          h('p', null, m('kb.nat.note.b')),
          h('div', { className: 'kbpv-native-act' },
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-md kbm-btn-primary', 'data-kbm': 'native-back', onClick: () => { kbNatOpenOurs() } }, m('kb.nat.back')),
            h('label', { className: 'kbpv-native-chk' },
              h('input', { type: 'checkbox', checked: hide !== true, 'data-kbm': 'native-show', onChange: (ev) => { const show = ev.target.checked === true; kbNatPrefSet(show !== true); setHide(show !== true); kbNatApply() } }),
              m('kb.nat.show'))))
      }
      /** A page that fails to render must never cost the user DSH's native page. */
      class KbBoundary extends React.Component {
        constructor (props) { super(props); this.state = { failed: false } }
        static getDerivedStateFromError () { return { failed: true } }
        componentDidCatch (e) { kbNatOwner = false; kbNatApply(); try { console.error('[kybernos-models] page crashed:', e) } catch (e2) { /* console gone */ } }
        render () {
          if (this.state.failed !== true) return this.props.children
          return h('div', { className: 'kbm-warn', 'data-kbm': 'crashed', role: 'alert' },
            h('b', null, m('kb.nat.crash.t')), ' ', m('kb.nat.crash.b'), ' ',
            h('button', { type: 'button', className: 'kbm-btn kbm-btn-sm kbm-btn-outline', onClick: () => { kbNatOpen() } }, m('kb.nat.open')))
        }
      }

      // KB-PV-PURE-BEGIN
      // ── Providers: the writes, in the shape the native Models page uses ────────
      // Measured on DSH 0.2.0-rc.2 (dsh-client-ui-settings-models): a typed key goes to
      // `credentials.set(ref, value)` and the profile records `apiKeyEnv`; a save writes
      // only the keys that changed (`set`) or went away (`unset`); a delete removes the
      // credential FIRST, then unsets the route. The page never asks for a variable name.
      const KB_PV_SLUG = /^[a-z0-9][a-z0-9-]{0,40}$/
      /** `<ROUTE>_API_KEY`, the reference the native page derives when the profile has none. Pure. */
      const kbPvKeyRef = (slug) => String(slug).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') + '_API_KEY'
      /** A parseable http(s) URL without an unfilled `${…}` template. Pure. */
      const kbPvUrlOk = (url) => /^https?:\/\/[^\s]+$/.test(String(url).trim()) && String(url).indexOf('${') < 0
      /** A server on this device or on a private network (localhost, 127.x, ::1, 10.x, 172.16-31.x, 192.168.x, 169.254.x, *.local): Ollama and LM Studio there ask for no key. Pure. */
      const kbPvKeylessUrl = (url) => {
        const host = String(url).trim().replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '').replace(/^[^@]*@/, '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '').toLowerCase()
        if (host === '') return false
        if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host === '::1') return true
        const ip = /^(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/.exec(host)
        if (ip === null) return false
        const a = Number(ip[1]); const b = Number(ip[2])
        return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254)
      }
      /** The engine refuses a turn on a route with no key ("No API key for provider"), so a custom route on a local or private server with the key left blank gets this neutral placeholder: the server ignores it. */
      const KB_PV_NOKEY = 'no-key-required'
      /** What goes into the vault for an add draft: the typed key, else the placeholder for a keyless local server, else nothing. Pure. */
      const kbPvKeyToStore = (d) => {
        const typed = String(d.key || '').trim()
        if (typed !== '') return typed
        return d.tab === 'custom' && kbPvKeylessUrl(d.url) ? KB_PV_NOKEY : ''
      }
      const kbPvIsObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
      /** The credential reference a route reads its key from: the one its profile names, else the one the catalogue gives that
       *  provider (a catalog add with the key left blank writes no `apiKeyEnv` yet), else null (a route that names no key at
       *  all, such as a local endpoint: nothing to say about it). Pure. */
      const kbPvKeyRefOf = (prof, catEnv) => (kbPvIsObj(prof) && typeof prof.apiKeyEnv === 'string' && prof.apiKeyEnv !== '' ? prof.apiKeyEnv : (typeof catEnv === 'string' && catEnv !== '' ? catEnv : null))
      /** 'ok' | 'missing' | 'unknown' for a route that has a key reference, 'none' for one that has not. A catalog provider added
       *  without its key is 'missing', like every other provider without one (it showed no dot at all: A3-32). Pure. */
      const kbPvKeyState = (prof, catEnv, keys) => {
        const ref = kbPvKeyRefOf(prof, catEnv)
        if (ref === null) return 'none'
        const st = keys !== null && typeof keys === 'object' ? keys[ref] : undefined
        return st === true ? 'ok' : (st === false ? 'missing' : 'unknown')
      }
      /** Which cards wait under a fold. A provider with no key (or switched off) answers nothing, so once at least one provider works they
       *  fold away and the first view is the ones that do; with none working everything stays in view (a fold over the whole page would
       *  hide the page). `flags` is one boolean per card, true = waiting. Pure. */
      const kbPvFold = (flags) => {
        const list = Array.isArray(flags) ? flags : []
        const waiting = list.filter((x) => x === true).length
        return { fold: waiting > 0 && waiting < list.length, waiting }
      }
      /** The providers that match a search: every word typed must be among the provider's own words (its slug, its name, the ids and names of the
       *  models it serves), case and accents ignored, so « claude » finds every provider that serves one. An empty query keeps everything. Pure. */
      const kbPvSearch = (items, q) => {
        const flat = (s) => String(s === undefined || s === null ? '' : s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
        const words = flat(q).split(/\s+/).filter((w) => w !== '')
        if (words.length === 0) return items
        return items.filter((x) => { const hay = flat(x.hay); return words.every((w) => hay.indexOf(w) >= 0) })
      }
      // ── Custom models of a catalog provider: a route of their own ──
      // The engine takes ONE `api` and ONE `baseURL` per route and none per model, and a model its installed catalog does not describe has
      // neither: on a route whose catalog serves several protocols it is refused (« model "x" needs an api… », then « …needs a baseURL… »).
      // Setting them on the route would bind every other model to them. So such a model lives in a COMPANION route of the provider
      // (`<route>-custom-<chat|resp|msgs>`, one per protocol, declared with its own api and address, the provider's key reference): the page
      // draws it as part of the provider (its card counts it, the Models tab lists it under the provider, the Edit panel removes it).
      /** The model the engine refuses for want of a protocol or an address, or null for any other message. Pure. */
      const kbPvRefusedModel = (message) => { const mm = /model "([^"]+)" needs (?:an api|a baseURL)/.exec(String(message === undefined || message === null ? '' : message)); return mm === null ? null : mm[1] }
      const KB_COMP_SUFFIX = { 'openai-completions': 'chat', 'openai-responses': 'resp', 'anthropic-messages': 'msgs' }
      const KB_COMP_RE = /^(.+)-custom-(chat|resp|msgs)$/
      /** The route that holds a provider's custom models for one protocol. Pure. */
      const kbCompanionSlug = (route, api) => route + '-custom-' + (KB_COMP_SUFFIX[api] !== undefined ? KB_COMP_SUFFIX[api] : 'chat')
      /** The provider a companion slug belongs to when that provider is among `known`, else null (a route that merely looks like one is not). Pure. */
      const kbCompanionOf = (slug, known) => { const mm = KB_COMP_RE.exec(String(slug)); return mm !== null && Array.isArray(known) && known.indexOf(mm[1]) >= 0 ? mm[1] : null }
      /** The companions of a provider among `slugs`. Pure. */
      const kbCompanionsOf = (route, slugs) => (Array.isArray(slugs) ? slugs : []).filter((s) => { const mm = KB_COMP_RE.exec(String(s)); return mm !== null && mm[1] === route })
      /** The profile of a companion: the provider's key reference, the protocol and address its models speak, and their entries (an entry that already exists
       *  keeps its tuned fields). `before` is the saved companion, if any. Pure. */
      const kbCompanionProfile = (parent, parentRoute, keyRef, api, baseURL, rows, before) => {
        const next = kbPvIsObj(before) ? { ...before } : {}
        const label = kbPvIsObj(parent) && typeof parent.displayName === 'string' && parent.displayName.trim() !== '' ? parent.displayName.trim() : parentRoute
        next.displayName = label + ' (custom)'
        next.api = api
        next.baseURL = baseURL
        if (typeof keyRef === 'string' && keyRef !== '') next.apiKeyEnv = keyRef
        const existing = Array.isArray(next.models) ? next.models : []
        const merged = kbPvMergeModels(existing, existing.map((e) => ({ id: e.id, name: typeof e.name === 'string' ? e.name : '' })).concat(rows))
        next.models = merged
        return next
      }
      /** Model rows (id + optional name) from a draft: drops blank ids, keeps the first of a duplicate. Pure. */
      const kbPvRows = (rows) => {
        const seen = new Set()
        const out = []
        for (const r of Array.isArray(rows) ? rows : []) {
          const id = String(r && r.id !== undefined ? r.id : '').trim()
          if (id === '' || seen.has(id)) continue
          seen.add(id)
          const row = { id, name: String(r && r.name !== undefined ? r.name : '').trim() }
          // What "Fetch available models" disclosed (capacities, input types) rides along on a new row.
          if (Number.isInteger(r.contextWindow) && r.contextWindow > 0) row.contextWindow = r.contextWindow
          if (Number.isInteger(r.maxTokens) && r.maxTokens > 0) row.maxTokens = r.maxTokens
          if (Array.isArray(r.input) && r.input.length > 0 && r.input.every((x) => typeof x === 'string')) row.input = r.input.slice()
          out.push(row)
        }
        return out
      }
      /** Draft model rows → the profile's `models`, keeping every other field the existing entry carried. Pure. */
      const kbPvMergeModels = (existing, rows) => {
        const byId = new Map()
        for (const e of Array.isArray(existing) ? existing : []) if (kbPvIsObj(e) && typeof e.id === 'string') byId.set(e.id, e)
        return kbPvRows(rows).map((r) => {
          // An entry that already exists keeps every field it carried (the user may have tuned them); a new one takes
          // what the endpoint disclosed.
          const base = byId.has(r.id) ? { ...byId.get(r.id) } : { id: r.id }
          if (!byId.has(r.id)) {
            if (r.contextWindow !== undefined) base.contextWindow = r.contextWindow
            if (r.maxTokens !== undefined) base.maxTokens = r.maxTokens
            if (r.input !== undefined) base.input = r.input
          }
          if (r.name === '') delete base.name
          else base.name = r.name
          return base
        })
      }
      /** The ops that turn `before` into `after` at `base`: a `set` per changed key, an `unset` per removed one. Pure. */
      const kbPvDiffOps = (base, before, after) => {
        const a = kbPvIsObj(before) ? before : {}
        const b = kbPvIsObj(after) ? after : {}
        const ops = []
        for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) ops.push({ op: 'set', path: [...base, k], value: b[k] })
        for (const k of Object.keys(a)) if (!(k in b)) ops.push({ op: 'unset', path: [...base, k] })
        return ops
      }
      /** Edit draft → the new profile. Display name / protocol only exist on hand-declared routes. Pure. */
      const kbPvEditProfile = (slug, before, d, custom) => {
        const next = { ...(kbPvIsObj(before) ? before : {}) }
        const url = String(d.url || '').trim().replace(/\/+$/, '')
        if (url === '') delete next.baseURL
        else next.baseURL = url
        if (custom === true) {
          const name = String(d.name || '').trim()
          if (name === '') delete next.displayName
          else next.displayName = name
          if (typeof d.proto === 'string' && d.proto !== '') next.api = d.proto
        }
        if (d.restoreModels === true) delete next.models // back to the adapter's built-in list
        else if (d.models !== undefined) {
          const models = kbPvMergeModels(next.models, d.models)
          if (models.length > 0 || Array.isArray(next.models)) next.models = models
        }
        if (String(d.key || '').trim() !== '' && typeof next.apiKeyEnv !== 'string') next.apiKeyEnv = kbPvKeyRef(slug)
        return next
      }
      /** The curated models of a catalog entry (a provider that only serves a named subset), or null. Pure. */
      const kbPvCuratedModels = (entry) => {
        if (!kbPvIsObj(entry) || !Array.isArray(entry.models)) return null
        const rows = kbPvRows(entry.models)
        return rows.length > 0 ? rows : null
      }
      /** Add draft → the profile to create. Pure. */
      const kbPvNewProfile = (d, entry) => {
        const slug = String(d.id || '').trim().toLowerCase()
        if (d.newSubscription && slug === 'openai-codex') {
          const models = kbPvMergeModels([], d.models)
          return models.length ? { models } : {}
        }
        const prof = { api: typeof d.proto === 'string' && d.proto !== '' ? d.proto : 'openai-completions', baseURL: String(d.url || '').trim().replace(/\/+$/, '') }
        const name = String(d.name || '').trim()
        if (name !== '') prof.displayName = name
        if (kbPvKeyToStore(d) !== '') prof.apiKeyEnv = String(d.env || '').trim() !== '' ? String(d.env).trim() : kbPvKeyRef(slug)
        // No `retryPolicy` and no empty `modelOverrides`: DSH 0.2.0-rc.2 rejects the old `{ attempts, … }` shape
        // (measured: "retryPolicy expected { mode: \"normal\", maxRetries?, … }"), and the engine's own default
        // (normal mode, bounded by the plugin's cap of 10) is what a new route should get.
        const curated = d.tab === 'catalog' ? kbPvCuratedModels(entry) : null
        const models = kbPvMergeModels([], curated !== null ? curated : d.models)
        if (models.length > 0) prof.models = models
        return prof
      }
      /** Why an add draft cannot be saved yet (a message key), or null. Pure. */
      const kbPvAddBlock = (d, takenSlugs) => {
        const slug = String(d.id || '').trim().toLowerCase()
        if (d.tab === 'catalog' && !d.prov) return 'pick'
        if (!KB_PV_SLUG.test(slug)) return 'slug'
        if (d.tab === 'custom' && kbPvRows(d.models).length === 0) return 'models'
        if (takenSlugs.indexOf(slug) >= 0) return 'taken'
        if (d.newSubscription && slug === 'openai-codex') return null
        if (!kbPvUrlOk(d.url)) return String(d.url || '').indexOf('${') >= 0 ? 'template' : 'url'
        return null
      }
      // KB-PV-PURE-END

      // KB-PV-ACTIONS-BEGIN
      const kbPvCredential = async (api, ref, value) => {
        const cr = api.credentials
        if (cr === null || cr === undefined || typeof cr.set !== 'function') return false
        try { const r = await kbMTimeout(cr.set(ref, value), 8000); return !(r !== null && r !== undefined && r.ok === false) } catch (e) { return false }
      }
      /** Create a provider. The key is stored after the route; a failed key never undoes the route. */
      const kbPvCreate = async (d) => {
        const api = kbMApi()
        if (api === null || api.settings === null) throw new Error(m('kb.models.error.remote'))
        if (KBM.writable !== true) throw new Error(m('kb.models.error.readonly'))
        const slug = String(d.id || '').trim().toLowerCase()
        const taken = KBM.routes.concat(KBM.parked.map((p) => p.slug))
        const block = kbPvAddBlock(d, taken)
        if (block !== null) throw new Error(m('kb.pv.err.' + block))
        const prof = kbPvNewProfile(d, d.tab === 'catalog' ? catDe(slug) : null)
        // A route the installed catalog does not describe serves nothing until its models are
        // listed (measured on gmicloud, 08/10: the native add refuses with “resolves no models”).
        // A catalog add with a pasted key asks the endpoint over the wire — the same
        // `llm.discoverModels` call the fetch panel uses — and adopts the answer as its list.
        if (prof.models === undefined && d.tab === 'catalog' && String(d.key || '').trim() !== '') {
          const found = await kbFetchRun(api, kbFetchProbe(slug, d))
          if (found.kind === 'found' && found.models.length > 0) prof.models = found.models.map(kbFetchAdopt)
          else if (found.kind === 'refused' && found.unavailable !== true) throw new Error(m('kb.prov.add.sans.modeles', { raison: found.message }))
        }
        const resp = await kbMMutateRetry(api, [{ op: 'set', path: ['providers', slug], value: prof }])
        await kbMJournal({ niveau: 'settings', route: slug, champ: 'provider', op: 'set', chemin: ['providers', slug], ok: resp.ok === true })
        if (resp.ok !== true) throw new Error(kbMErrText(resp))
        let keyOk = null
        if (kbPvKeyToStore(d) !== '') keyOk = await kbPvCredential(api, prof.apiKeyEnv, kbPvKeyToStore(d))
        await kbMLoad()
        return { slug, keyOk }
      }
      /** Save an edit: only changed fields are written; a typed key goes to the credential store. */
      const kbPvSave = async (slug, d) => {
        const api = kbMApi()
        if (api === null || api.settings === null) throw new Error(m('kb.models.error.remote'))
        if (KBM.writable !== true) throw new Error(m('kb.models.error.readonly'))
        const before = kbMOBJ(KBM.userProviders)[slug]
        if (!kbPvIsObj(before)) throw new Error(m('kb.prov.off.locked'))
        const custom = d.custom === true
        if (String(d.url || '').trim() !== '' && !kbPvUrlOk(d.url)) throw new Error(m('kb.pv.err.url'))
        const after = kbPvEditProfile(slug, before, d, custom)
        const ops = kbPvDiffOps(['providers', slug], before, after)
        if (ops.length > 0) {
          const resp = await kbMMutateRetry(api, ops)
          await kbMJournal({ niveau: 'settings', route: slug, champ: 'provider', op: 'edit', chemin: ['providers', slug], ok: resp.ok === true })
          if (resp.ok !== true) throw new Error(kbMErrText(resp))
        }
        let keyOk = null
        if (String(d.key || '').trim() !== '') keyOk = await kbPvCredential(api, typeof after.apiKeyEnv === 'string' ? after.apiKeyEnv : kbPvKeyRef(slug), String(d.key).trim())
        await kbMLoad()
        return { changed: ops.length, keyOk }
      }
      /** Delete = credential first, then the route (the order the native page uses); a stale parked copy goes too. */
      const kbPvDelete = async (slug) => {
        const api = kbMApi()
        if (api === null || api.settings === null) throw new Error(m('kb.models.error.remote'))
        if (KBM.writable !== true) throw new Error(m('kb.models.error.readonly'))
        const bloc = kbMParkBlock(slug, KBM.userProviders, KBM.baseProviders)
        if (bloc !== null) throw new Error(m(bloc === 'managed' ? 'kb.prov.off.managed' : 'kb.prov.off.locked'))
        const prof = kbMOBJ(KBM.userProviders)[slug]
        if (typeof prof.apiKeyEnv === 'string' && api.credentials !== null && api.credentials !== undefined && typeof api.credentials.unset === 'function') {
          let r = null
          try { r = await kbMTimeout(api.credentials.unset(prof.apiKeyEnv), 8000) } catch (e) { r = { ok: false, error: { message: String(e && e.message ? e.message : e) } } }
          if (r !== null && r !== undefined && r.ok === false) throw new Error(String(r.error && r.error.message ? r.error.message : 'credential'))
        }
        const gone = [slug].concat(kbCompanionsOf(slug, KBM.routes))
        const resp = await kbMMutateRetry(api, gone.map((s) => ({ op: 'unset', path: ['providers', s] })))
        await kbMJournal({ niveau: 'settings', route: slug, champ: 'provider', op: 'delete', chemin: ['providers', slug], ok: resp.ok === true })
        if (resp.ok !== true) throw new Error(kbMErrText(resp))
        if (KBM.parked.some((p) => p.slug === slug)) { try { await kbMParkCall('forget', { slug }) } catch (e) { /* the copy stays hidden */ } }
        await kbMLoad()
      }
      /** Ask the host which protocol a model speaks (it asks the provider, with the stored key). When it cannot say, OpenAI chat at the provider's
       *  address. Never throws. */
      const kbCompanionProbe = async (route, id, base) => {
        try {
          const res = await kbMTimeout(fetch('/kybernos-models/models/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ route, model: id }) }), 45000)
          let out = null
          if (res !== null && res !== undefined && typeof res.json === 'function') { try { out = await res.json() } catch (e) { out = null } }
          if (kbPvIsObj(out) && out.ok === true && typeof out.api === 'string' && typeof out.baseURL === 'string') return { api: out.api, baseURL: out.baseURL, found: true }
        } catch (e) { /* the default below */ }
        return { api: 'openai-completions', baseURL: base, found: false }
      }
      /** Add custom models to a provider: one companion route per protocol, created or completed. `guessed` counts the models whose protocol could not be
       *  confirmed (the default was taken). */
      const kbCompanionAdd = async (api, route, rows) => {
        const parent = kbMOBJ(KBM.userProviders)[route]
        const entry = catDe(route)
        const keyRef = kbPvKeyRefOf(parent, entry !== null ? entry.env : null)
        const base = kbPvIsObj(parent) && typeof parent.baseURL === 'string' && parent.baseURL !== '' ? parent.baseURL : (entry !== null && typeof entry.url === 'string' ? entry.url : '')
        if (base === '') throw new Error(m('kb.pv.err.nobase'))
        const groups = new Map()
        let guessed = 0
        for (const row of rows) {
          const pr = await kbCompanionProbe(route, String(row.id).trim(), base)
          if (pr.found !== true) guessed += 1
          const slug = kbCompanionSlug(route, pr.api)
          if (!groups.has(slug)) groups.set(slug, { api: pr.api, baseURL: pr.baseURL, rows: [] })
          groups.get(slug).rows.push(row)
        }
        for (const [slug, g] of groups) {
          const before = kbMOBJ(KBM.userProviders)[slug]
          const after = kbCompanionProfile(parent, route, keyRef, g.api, g.baseURL, g.rows, before)
          const ops = kbPvIsObj(before) ? kbPvDiffOps(['providers', slug], before, after) : [{ op: 'set', path: ['providers', slug], value: after }]
          const resp = await kbMMutateRetry(api, ops)
          await kbMJournal({ niveau: 'settings', route: slug, champ: 'provider', op: 'set', chemin: ['providers', slug], ok: resp.ok === true })
          if (resp.ok !== true) throw new Error(kbMErrText(resp))
        }
        return { routes: Array.from(groups.keys()), guessed }
      }
      /** Remove one custom model from the provider's companions; a companion left with no model goes with it. */
      const kbCompanionRemove = async (route, id) => {
        const api = kbMApi()
        if (api === null || api.settings === null) throw new Error(m('kb.models.error.remote'))
        if (KBM.writable !== true) throw new Error(m('kb.models.error.readonly'))
        const ops = []
        for (const slug of kbCompanionsOf(route, KBM.routes)) {
          const prof = kbMOBJ(KBM.userProviders)[slug]
          const list = kbPvIsObj(prof) && Array.isArray(prof.models) ? prof.models : []
          if (!list.some((x) => kbPvIsObj(x) && x.id === id)) continue
          const rest = list.filter((x) => !(kbPvIsObj(x) && x.id === id))
          if (rest.length === 0) ops.push({ op: 'unset', path: ['providers', slug] })
          else ops.push({ op: 'set', path: ['providers', slug, 'models'], value: rest })
        }
        if (ops.length === 0) return false
        const resp = await kbMMutateRetry(api, ops)
        await kbMJournal({ niveau: 'settings', route, champ: 'provider', op: 'edit', chemin: ['providers', route + '-custom'], ok: resp.ok === true })
        if (resp.ok !== true) throw new Error(kbMErrText(resp))
        await kbMLoad()
        return true
      }
      /** Save an edit. A model the engine refuses for want of a protocol or an address (outside its catalog, on a provider whose catalog serves several)
       *  is not an error: it becomes a custom model of the provider (kbCompanionAdd) and the rest is saved as usual. */
      const kbPvSaveSmart = async (slug, d) => {
        const api = kbMApi()
        const extra = []
        let draft = d
        let out = null
        for (let guard = 0; guard < 80 && out === null; guard += 1) {
          try { out = await kbPvSave(slug, draft) } catch (e) {
            const bad = kbPvRefusedModel(e && e.message)
            const rows = Array.isArray(draft.models) ? draft.models : []
            if (bad === null || !rows.some((r) => String(r.id).trim() === bad)) throw e
            // The refused row and every row flagged as outside the catalog (the same cause): they move to the companion.
            const moving = rows.filter((r) => String(r.id).trim() === bad || r.outside === true)
            for (const r of moving) if (!extra.some((x) => String(x.id).trim() === String(r.id).trim())) extra.push(r)
            draft = { ...draft, models: rows.filter((r) => moving.indexOf(r) < 0), touched: true }
          }
        }
        if (out === null) throw new Error(m('kb.pv.save.err', { slug, raison: 'too many refused models' }))
        let custom = null
        if (extra.length > 0) { custom = await kbCompanionAdd(api, slug, extra); await kbMLoad() }
        return { ...out, custom, customN: extra.length }
      }
      /** « Free with your own key »: list the provider's models with the typed key, keep the free ones, write the route (created when
       *  missing, its own rows kept when it exists), store the key, then ask one free model for a word to prove the key works.
       *  Returns { n, model, proof: 'ok' | 'busy' | 'fail' | 'unknown' }; throws a sentence the page shows. */
      const kbFreeConnect = async (entry, key) => {
        const typed = String(key || '').trim()
        if (typed === '') throw new Error(m('kb.fk.err.nokey'))
        const live = await kbFetchLive({ provider: entry.id, apiKey: typed, baseURL: entry.url, api: 'openai-completions' })
        if (live.kind !== 'found') { const w = kbFetchWhy(live); throw new Error(m(w.key, w.vars)) }
        const free = kbFreePick(entry.regle, live.models)
        if (free.length === 0) throw new Error(m('kb.fk.err.none', { nom: entry.nom }))
        const api = kbMApi()
        if (api === null || api.settings === null) throw new Error(m('kb.models.error.remote'))
        const freeRows = free.map((c) => { const r = kbFetchAdopt(c); delete r.outside; return r })
        // A new route is written with its free models and the key in one go. A route the engine's catalog does not describe
        // (Kilo, Requesty, SEA-LION…) can only be declared that way (measured 2026-12-07: a bare one « resolves no models »).
        // A route the catalog describes refuses a model it does not know (« model X needs an api »): that one is created bare,
        // then written like an edit, whose save moves the unknown models to the provider's companion route (kbPvSaveSmart).
        // A provider the person switched off earlier (« parked ») still holds its name: creating it again is refused (« This provider
        // already exists », seen on Groq and NVIDIA in the owner's app, 2026-12-08). Connecting a key is a clear wish to use it: it is
        // switched back on, then written like an edit.
        await kbMLoadParked()
        if (KBM.routes.indexOf(entry.id) < 0 && KBM.parked.some((p) => p !== null && typeof p === 'object' && p.slug === entry.id)) await kbMEnable(entry.id)
        let created = false
        if (KBM.routes.indexOf(entry.id) < 0) {
          const base = { tab: 'catalog', prov: entry.id, id: entry.id, name: entry.nom, url: entry.url, proto: 'openai-completions', env: entry.env }
          try {
            const c = await kbPvCreate({ ...base, key: typed, models: freeRows })
            if (c.keyOk === false) throw new Error(m('kb.pv.saved.key.ko'))
            created = true
          } catch (e) {
            if (kbPvRefusedModel(e && e.message) === null) throw e
            await kbPvCreate({ ...base, key: '', models: [] })
          }
        }
        if (created !== true) {
          const d = pvEditDraft(entry.id)
          const rows = kbFreeRows(d.hadModels === true ? d.models : [], freeRows)
          const out = await kbPvSaveSmart(entry.id, { ...d, key: typed, models: rows, touched: true })
          if (out.keyOk === false) throw new Error(m('kb.pv.saved.key.ko'))
        }
        await kbMLoad()
        // The proof: one tiny call to the first free model, through the route that now holds it, with the stored key.
        const first = free[0].id
        const prof = kbMOBJ(KBM.userProviders)[entry.id]
        const onMain = kbPvIsObj(prof) && Array.isArray(prof.models) && prof.models.some((r) => kbPvIsObj(r) && r.id === first)
        let proof = 'unknown'
        try {
          const res = await kbMTimeout(fetch('/kybernos-models/models/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ route: onMain ? entry.id : kbCompanionSlug(entry.id, 'openai-completions'), model: first }) }), 45000)
          let o = null
          if (res !== null && res !== undefined && typeof res.json === 'function') { try { o = await res.json() } catch (e) { o = null } }
          proof = kbFreeProof(o)
        } catch (e) { proof = 'unknown' }
        return { n: free.length, model: first, proof }
      }
      // KB-PV-ACTIONS-END
      // KB-QK-BEGIN
      // ── A key pasted outside this page: the first-run wizard's seam (window.__KB_MODELS__) ───────────────
      // The wizard asks for a provider and a key, nothing else; the write is the one the Add provider flow makes (kbPvCreate,
      // or, when the route is already declared, only its key), so a key saved from the wizard looks exactly like one saved here.
      // The four providers the wizard offers first (the others come from `catalogue()`): the address and the key reference come from the shipped catalogue.
      const KB_QK_PROVIDERS = ['anthropic', 'openai', 'deepseek', 'google']
      const kbQkEntry = async (provider) => {
        let entry = catDe(provider)
        if (entry === null || typeof entry.url !== 'string' || entry.url === '') {
          try {
            const r = await fetch('/kybernos-models/providers', { headers: { accept: 'application/json' } })
            const b = r.status === 200 ? await r.json() : null
            if (b !== null && Array.isArray(b.providers) && b.providers.length > 0) { KB_CATALOGUE = kbCatalogueFusion(b.providers); entry = catDe(provider) }
          } catch (e) { entry = null }
        }
        return entry !== null && typeof entry.url === 'string' && entry.url !== '' && entry.url.indexOf('${') < 0 ? entry : null
      }
      /** The catalogue the wizard lists under « Other providers »: every provider of the shipped catalogue with its address, docs page,
       *  local logo id (or null) and free-quota flag, plus the popular ids, in the order of this page. Read from the host once when
       *  only the short built-in list is there. `usable` says whether a key can be saved here (an address the catalogue knows). */
      const kbQuickCatalogue = async () => {
        if (KB_CATALOGUE === PROV_CATALOG) {
          try {
            const r = await fetch('/kybernos-models/providers', { headers: { accept: 'application/json' } })
            const b = r.status === 200 ? await r.json() : null
            if (b !== null && Array.isArray(b.providers) && b.providers.length > 0) KB_CATALOGUE = kbCatalogueFusion(b.providers)
          } catch (e) { /* the short built-in list stays */ }
        }
        const providers = KB_CATALOGUE.map((p) => {
          const url = typeof p.url === 'string' ? p.url : ''
          const logoId = p.logo === true ? p.id : (typeof p.logo === 'string' && p.logo !== '' ? kbLogoLocalId(p.logo, KB_CATALOGUE) : null)
          return { id: p.id, nom: p.nom, doc: typeof p.doc === 'string' ? p.doc : '', logoId: logoId, libre: p.libre === true, usable: url !== '' && url.indexOf('${') < 0 }
        })
        return { ok: true, popular: POPULAIRES.slice(), providers: providers }
      }
      /** @returns {Promise<{ok:true,slug:string,existed:boolean}|{ok:false,reason:string}>} reason is a code, never a provider's words */
      const kbQuickKey = async (provider, key) => {
        // Any provider of the catalogue (the entry lookup below refuses the others and the ones whose address is the account's own).
        if (typeof provider !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,60}$/.test(provider)) return { ok: false, reason: 'unknown_provider' }
        const value = typeof key === 'string' ? key.trim() : ''
        if (value === '') return { ok: false, reason: 'empty' }
        const api = kbMApi()
        if (api === null || api.settings === null) return { ok: false, reason: 'unavailable' }
        try {
          await kbMLoad()
          if (KBM.loadError !== null && KBM.loadError !== undefined) return { ok: false, reason: 'unavailable' }
          if (KBM.writable !== true) return { ok: false, reason: 'readonly' }
          const entry = await kbQkEntry(provider)
          if (entry === null) return { ok: false, reason: 'unknown_provider' }
          const declared = kbMOBJ(KBM.userProviders)[provider]
          if (kbPvIsObj(declared)) {
            // Already a route of this profile: only its key is missing or stale.
            const ref = typeof declared.apiKeyEnv === 'string' && declared.apiKeyEnv !== '' ? declared.apiKeyEnv : kbPvKeyRef(provider)
            if (ref !== declared.apiKeyEnv) {
              const resp = await kbMMutateRetry(api, [{ op: 'set', path: ['providers', provider, 'apiKeyEnv'], value: ref }])
              if (resp.ok !== true) return { ok: false, reason: 'write_refused' }
            }
            const stored = await kbPvCredential(api, ref, value)
            await kbMLoad()
            return stored === true ? { ok: true, slug: provider, existed: true } : { ok: false, reason: 'key_not_stored' }
          }
          const made = await kbPvCreate({ tab: 'catalog', prov: provider, id: provider, name: entry.nom, url: entry.url, proto: 'openai-completions', key: value, models: [] })
          return made.keyOk === false ? { ok: false, reason: 'key_not_stored' } : { ok: true, slug: made.slug, existed: false }
        } catch (e) { return { ok: false, reason: 'refused' } }
      }
      /** Store one credential by its reference, for a route that is already declared and only lacks its key (the chat's card
       *  names it from the engine's own sentence). The reference must be a `*_API_KEY` name: nothing else is written here. */
      const kbQuickCredential = async (ref, key) => {
        if (typeof ref !== 'string' || !/^[A-Z][A-Z0-9_]{1,78}_API_KEY$/.test(ref)) return { ok: false, reason: 'bad_reference' }
        const value = typeof key === 'string' ? key.trim() : ''
        if (value === '') return { ok: false, reason: 'empty' }
        const api = kbMApi()
        if (api === null || api.credentials === null || api.credentials === undefined) return { ok: false, reason: 'unavailable' }
        try {
          const stored = await kbPvCredential(api, ref, value)
          if (stored !== true) return { ok: false, reason: 'key_not_stored' }
          try { await kbMLoad() } catch (e) { /* the page refreshes on its next load */ }
          return { ok: true }
        } catch (e) { return { ok: false, reason: 'refused' } }
      }
      // KB-QK-END
      // KB-FETCH-PURE-BEGIN
      // ── Fetch available models: ask the engine which models a provider serves ──
      // Measured on DSH 0.2.0-rc.2 (`llm.discoverModels(settingsNs, request)`, the call the native page makes): a route
      // the adapter's own catalog describes is answered from that catalog with no network call; a gateway or a
      // self-hosted server is asked over the wire, with the typed key for this call alone (never stored). Every
      // field but the id is optional. Nothing is written until the user applies the panel.
      /** The request for a draft. An edit names its route; an add (custom) names the endpoint the form shows. Pure. */
      const kbFetchProbe = (route, d) => {
        const p = {}
        const url = String(d.url || '').trim().replace(/\/+$/, '')
        if (typeof route === 'string' && route !== '') p.provider = route
        if (url !== '') p.baseURL = url
        if ((d.custom === true || d.tab === 'custom') && typeof d.proto === 'string' && d.proto !== '') p.api = d.proto
        if (String(d.key || '').trim() !== '') p.apiKey = String(d.key).trim()
        return p
      }
      /** Whether there is anything to ask: a route to name, or an endpoint. Pure. */
      const kbFetchAskable = (p) => typeof p.provider === 'string' || (typeof p.baseURL === 'string' && p.baseURL !== '')
      /** The well-formed candidates of an answer: a string id, the first of a duplicate, typed optional fields. Pure. */
      const kbFetchCandidates = (list) => {
        const seen = new Set()
        const out = []
        for (const c of Array.isArray(list) ? list : []) {
          if (c === null || typeof c !== 'object' || typeof c.id !== 'string' || c.id.trim() === '' || seen.has(c.id)) continue
          seen.add(c.id)
          const one = { id: c.id }
          if (typeof c.name === 'string' && c.name.trim() !== '') one.name = c.name.trim()
          if (Number.isInteger(c.contextWindow) && c.contextWindow > 0) one.contextWindow = c.contextWindow
          if (Number.isInteger(c.maxTokens) && c.maxTokens > 0) one.maxTokens = c.maxTokens
          if (Array.isArray(c.inputModalities) && c.inputModalities.every((x) => typeof x === 'string')) one.input = c.inputModalities.slice()
          if (c.free === true) one.free = true
          out.push(one)
        }
        return out
      }
      /** The engine's answer as found / refused, never a throw. A timeout is told apart (its own message). Pure. */
      const kbFetchOutcome = (r) => {
        if (r !== null && typeof r === 'object' && r.ok === true && Array.isArray(r.value)) return { kind: 'found', models: kbFetchCandidates(r.value) }
        const e = r !== null && typeof r === 'object' && r.error !== null && typeof r.error === 'object' ? r.error : {}
        return { kind: 'refused', timeout: e.code === 'timeout', message: typeof e.message === 'string' ? e.message : '' }
      }
      /** A candidate as a draft row: id and name, plus the capacities the endpoint disclosed. Pure. */
      const kbFetchAdopt = (c) => {
        const row = { id: c.id, name: c.name !== undefined ? c.name : '' }
        if (c.contextWindow !== undefined) row.contextWindow = c.contextWindow
        if (c.maxTokens !== undefined) row.maxTokens = c.maxTokens
        if (c.input !== undefined) row.input = c.input.slice()
        if (c.undescribed === true) row.outside = true // outside the engine's catalog: a custom model of the provider (see kbCompanionAdd)
        return row
      }
      /** The ids ticked on opening: those not already in the draft (a model already there has nothing to adopt). Pure. */
      const kbFetchPreselect = (cands, rows) => {
        const have = new Set((Array.isArray(rows) ? rows : []).map((r) => String(r && r.id !== undefined ? r.id : '').trim()))
        const picked = {}
        for (const c of cands) if (!have.has(c.id) && c.undescribed !== true) picked[c.id] = true
        return picked
      }
      /** Search over id and display name, case-insensitive. Pure. */
      const kbFetchFilter = (cands, q) => {
        const t = String(q || '').trim().toLowerCase()
        return t === '' ? cands : cands.filter((c) => c.id.toLowerCase().indexOf(t) >= 0 || (c.name !== undefined && c.name.toLowerCase().indexOf(t) >= 0))
      }
      /** The draft rows plus the ticked candidates. A row already there is kept exactly as it is (it may be tuned);
       *  the empty placeholder rows of the form go. Pure. */
      const kbFetchApply = (rows, cands, picked) => {
        const kept = (Array.isArray(rows) ? rows : []).filter((r) => String(r && r.id !== undefined ? r.id : '').trim() !== '' || String(r && r.name !== undefined ? r.name : '').trim() !== '')
        const have = new Set(kept.map((r) => String(r.id).trim()))
        const out = kept.slice()
        for (const c of cands) if (picked[c.id] === true && !have.has(c.id)) out.push(kbFetchAdopt(c))
        return out
      }
      /** The size of a fetched model, in the same words as the Context column (kbCapLabel): 256000 is "256K", 262144 "262.1K". Pure. */
      const kbFetchSize = (n) => kbCapLabel(n)
      /** The host's live answer (`POST /kybernos-models/models/live`) as found, or the reason there is none. Never a throw. Pure. */
      const kbFetchLiveOutcome = (r) => {
        if (r !== null && typeof r === 'object' && r.ok === true && Array.isArray(r.models)) return { kind: 'found', models: kbFetchCandidates(r.models), url: typeof r.url === 'string' ? r.url : '' }
        const o = r !== null && typeof r === 'object' ? r : {}
        return { kind: 'none', why: typeof o.error === 'string' ? o.error : 'host', status: Number.isInteger(o.status) ? o.status : 0, detail: typeof o.detail === 'string' ? o.detail : '' }
      }
      /** The live ids, each with the name and capacities the engine's catalog gives it where the endpoint disclosed none. The live list
       *  decides which models exist; the catalog only fills in what a bare `{id}` listing leaves out. Pure. */
      const kbFetchMerge = (live, catalog) => {
        const by = new Map((Array.isArray(catalog) ? catalog : []).map((c) => [c.id, c]))
        return live.map((c) => {
          const k = by.get(c.id)
          if (k === undefined) return c
          const one = { ...c }
          if ((one.name === undefined || one.name === one.id) && k.name !== undefined && k.name !== k.id) one.name = k.name
          if (one.contextWindow === undefined && k.contextWindow !== undefined) one.contextWindow = k.contextWindow
          if (one.maxTokens === undefined && k.maxTokens !== undefined) one.maxTokens = k.maxTokens
          if (one.input === undefined && k.input !== undefined) one.input = k.input
          return one
        })
      }
      /** Why there is no live list, as a string key and its values (the page words it). 401 and 403 say « the key »; any other refusal says what the provider said. Pure. */
      const kbFetchWhy = (none) => {
        const s = none.status
        if (none.why === 'refused') return s === 401 || s === 403 ? { key: 'kb.fetch.why.key', vars: { status: s } } : { key: 'kb.fetch.why.refused', vars: { status: s, detail: none.detail !== '' ? ': ' + none.detail : '' } }
        const keys = { unreachable: 'kb.fetch.why.unreachable', 'bad-reply': 'kb.fetch.why.bad', 'too-big': 'kb.fetch.why.big', host: 'kb.fetch.why.host' }
        return { key: keys[none.why] !== undefined ? keys[none.why] : 'kb.fetch.why.noaddr', vars: {} }
      }
      /** Tag the candidates the engine's catalog does not describe (`described` is its ids): they are added as custom models of the provider, so
       *  they are not ticked on opening. `described` null or empty = the engine could not say: nothing is tagged. Pure. */
      const kbFetchTagUndescribed = (cands, described) => {
        if (!Array.isArray(described) || described.length === 0) return cands
        const known = new Set(described)
        return cands.map((c) => (known.has(c.id) ? c : { ...c, undescribed: true }))
      }
      /** The host name of an address, for « Live list from opencode.ai ». Pure. */
      const kbFetchHost = (url) => { try { return new URL(String(url)).hostname } catch (e) { return String(url) } }
      /** The ids a refresh found that the sheet did not have: not in the previous list (`before`), not already a row or a custom model (`have`).
       *  A model already there keeps its row exactly as it is — the refresh only ever adds. Pure. */
      const kbRefreshNewIds = (before, models, have) => {
        const seen = new Set()
        for (const x of Array.isArray(before) ? before : []) if (typeof x === 'string' && x.trim() !== '') seen.add(x.trim())
        for (const x of Array.isArray(have) ? have : []) if (typeof x === 'string' && x.trim() !== '') seen.add(x.trim())
        const out = []
        for (const c of Array.isArray(models) ? models : []) {
          if (c === null || typeof c !== 'object' || typeof c.id !== 'string' || c.id.trim() === '' || seen.has(c.id)) continue
          seen.add(c.id)
          out.push(c.id)
        }
        return out
      }
      /** The rows with their names refreshed from a live list: a row whose id the live list names differently takes the live
       *  name, every other field untouched. Choice: always apply the live name, even over a name typed in this draft — the
       *  provider renamed the model, the stale label serves no one, and the name input stays editable afterwards. The bare
       *  id never overwrites a name. Returns the same array when nothing changed. Pure. */
      const kbRefreshRenamedRows = (rows, cands) => {
        const list = Array.isArray(rows) ? rows : []
        const by = new Map()
        for (const c of Array.isArray(cands) ? cands : []) if (c !== null && typeof c === 'object' && typeof c.id === 'string' && typeof c.name === 'string' && c.name !== '' && c.name !== c.id && !by.has(c.id)) by.set(c.id, c.name)
        const renamed = []
        const out = list.map((r) => {
          if (r === null || typeof r !== 'object') return r
          const id = String(r.id !== undefined ? r.id : '').trim()
          const name = by.get(id)
          if (name === undefined || name === r.name) return r
          if (!renamed.includes(id)) renamed.push(id)
          return { ...r, name }
        })
        return renamed.length > 0 ? { rows: out, renamed } : { rows: list, renamed }
      }
      // KB-FETCH-PURE-END
      // KB-FETCH-ACTIONS-BEGIN
      /** Ask the engine. Never throws: a service this DSH lacks, a refusal and a timeout all come back as `refused`. */
      const kbFetchEngine = async (api, probe) => {
        const llm = api === null ? null : api.llm
        if (llm === null || llm === undefined || typeof llm.discoverModels !== 'function') return { kind: 'refused', timeout: false, message: '', unavailable: true }
        try { return kbFetchOutcome(await kbMTimeout(llm.discoverModels(KB_NS, probe), 30000)) }
        catch (e) { return { kind: 'refused', timeout: false, message: String(e && e.message ? e.message : e) } }
      }
      /** Ask the host for the provider's own list, right now (live-models.mjs). Never throws: a host without the route (not restarted yet),
       *  a timeout and a refusal all come back as `none` with their reason. */
      const kbFetchLive = async (probe) => {
        try {
          const body = { route: probe.provider }
          // The address being typed is not saved yet: the list is the provider's own (the host reads its saved or catalogue address). It goes along
          // only beside a key typed for the same call: the person typed both, so the key may go where they said (live-models.mjs).
          if (typeof probe.apiKey === 'string') { body.key = probe.apiKey; if (typeof probe.baseURL === 'string') body.baseURL = probe.baseURL; if (typeof probe.api === 'string') body.api = probe.api }
          const res = await kbMTimeout(fetch('/kybernos-models/models/live', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), 25000)
          if (res === null || res === undefined || typeof res.json !== 'function') return kbFetchLiveOutcome(null)
          let out = null
          try { out = await res.json() } catch (e) { out = null }
          return kbFetchLiveOutcome(out)
        } catch (e) { return kbFetchLiveOutcome(null) }
      }
      /** Fetch available models. By default the engine answers (a route its adapter ships a catalog of is answered from that catalog,
       *  with no network call). `opts.live` asks the provider's own endpoint first, through the host, so a model added yesterday shows
       *  up; the engine's answer is the fallback (and says why the live one is missing), and where the endpoint lists bare ids only it
       *  fills in the capacities its catalog knows. Never throws. */
      const kbFetchRun = async (api, probe, opts) => {
        if (opts === undefined || opts === null || opts.live !== true || typeof probe.provider !== 'string') return kbFetchEngine(api, probe)
        const live = await kbFetchLive(probe)
        if (live.kind === 'found') {
          let models = live.models
          let described = null
          if (models.length > 0) {
            const eng = await kbFetchEngine(api, probe)
            if (eng.kind === 'found') { described = eng.models.map((c) => c.id); models = kbFetchMerge(models, eng.models) }
          }
          return { kind: 'found', models, live: true, url: live.url, described }
        }
        const eng = await kbFetchEngine(api, probe)
        return eng.kind === 'found' ? { ...eng, live: false, why: kbFetchWhy(live) } : { ...eng, why: kbFetchWhy(live) }
      }
      // KB-FETCH-ACTIONS-END
      // KB-SHEET-PURE-BEGIN
      // ── The provider sheet: does the key work, which models are on, is a custom model real ──
      // Everything here decides from data already read; nothing writes. The sheet asks the provider by itself when it opens and
      // when a key is pasted, and no answer ever blocks "Apply": a refused key or an unknown model only changes the button's words.
      /** A key that cannot be real: sent beside a stored key's route to learn whether the provider lists its models to anyone. */
      const KB_SHEET_JUNK = 'kybernos-key-check-0000'
      /** The state of the key from the fetch answer: 'ok' | 'refused' | 'unreachable' | 'unknown', with the HTTP status of a refusal. Pure. */
      const kbSheetKeyOf = (out) => {
        if (out !== null && typeof out === 'object' && out.kind === 'found' && out.live !== false) return { st: 'ok', status: 0 }
        const why = out !== null && typeof out === 'object' && out.why !== null && typeof out.why === 'object' ? out.why : null
        if (why !== null && why.key === 'kb.fetch.why.key') return { st: 'refused', status: why.vars !== undefined && Number.isInteger(why.vars.status) ? why.vars.status : 0 }
        if (why !== null && why.key === 'kb.fetch.why.unreachable') return { st: 'unreachable', status: 0 }
        return { st: 'unknown', status: 0 }
      }
      /** The message for a failed fetch: { key, vars }. Pure. */
      const kbSheetErrOf = (out) => (out.unavailable === true ? { key: 'kb.fetch.unavailable' } : (out.timeout === true ? { key: 'kb.fetch.timeout' } : { key: 'kb.fetch.err', vars: { raison: typeof out.message === 'string' && out.message !== '' ? out.message : '—' } }))
      /** The ids ticked now: the user's choice once made, else what the route serves today (`served`, a Set); after « restore », the models the catalog describes. Pure. */
      const kbSheetPick = (d, served, list) => {
        if (d.restoreModels === true) { const o = {}; for (const c of list) if (c.undescribed !== true) o[c.id] = true; return o }
        if (d.pick !== null && d.pick !== undefined) return d.pick
        const o = {}
        for (const c of list) if (served.has(c.id)) o[c.id] = true
        return o
      }
      /** The `models` to write for the draft, or undefined when nothing about the models changed. A ticked candidate becomes a row (an existing row keeps what
       *  it carried); a row that is not a candidate (a custom model the user typed) stays whatever is ticked. `restore` removes the override. Pure. */
      const kbSheetModels = (d) => {
        if (d.restoreModels === true) return []
        const rows = Array.isArray(d.models) ? d.models : []
        if (d.pick === null || d.pick === undefined || !Array.isArray(d.cands)) return d.touched === true ? rows : undefined
        const have = new Map(rows.map((r) => [String(r.id).trim(), r]))
        const known = new Set(d.cands.map((c) => c.id))
        const out = []
        for (const c of d.cands) if (d.pick[c.id] === true) out.push(have.has(c.id) ? have.get(c.id) : kbFetchAdopt(c))
        for (const r of rows) if (!known.has(String(r.id).trim()) && String(r.id).trim() !== '') out.push(r)
        return out
      }
      /** The verdict of one custom model from the host's probe answer: 'ok' | 'busy' | 'fail' | 'unknown'. Pure. */
      const kbSheetProbeState = (out) => {
        if (out !== null && typeof out === 'object') {
          if (out.ok === true) return 'ok'
          if (out.error === 'rate-limited') return 'busy'
          if (out.error === 'unknown-protocol') return 'fail'
        }
        return 'unknown'
      }
      /** Whether Apply should say « anyway »: the key was refused or could not be checked, or a custom model does not answer. Pure. */
      const kbSheetAnyway = (d) => ['refused', 'unreachable', 'unknown'].indexOf(d.ck) >= 0 || Object.values(d.mst || {}).some((v) => v === 'fail')
      // KB-SHEET-PURE-END
      // KB-SHEET-ACTIONS-BEGIN
      /** Ask the provider for its models with the key typed (else the stored one) and read the key's state off the answer. When the list came back
       *  with a key, a second call with a key that cannot be real tells a provider that lists its models to anyone ('listed': the key is not proven
       *  by the list). Never throws. `o`: { keyed }. A hand-declared route is asked through the host too (its saved address and protocol): that is the
       *  answer that carries the provider's HTTP status, which the key's verdict needs. */
      const kbSheetCheck = async (api, probe, o) => {
        const out = probe.provider === 'openai-codex' ? await kbFetchEngine(api, { provider: probe.provider }) : await kbFetchRun(api, probe, { live: true })
        const key = kbSheetKeyOf(out)
        let ck = key.st
        if (ck === 'ok' && out.live === true && o.keyed === true) {
          const pub = await kbFetchLive({ ...probe, apiKey: KB_SHEET_JUNK })
          if (pub.kind === 'found') ck = 'listed'
        }
        if (out.kind !== 'found') return { ck, status: key.status, cands: null, src: null, err: kbSheetErrOf(out) }
        const live = out.live === true
        return { ck, status: key.status, cands: live ? kbFetchTagUndescribed(out.models, out.described) : out.models, src: live ? { live: true, url: out.url } : (out.live === false ? { live: false, why: out.why } : null), err: out.models.length === 0 ? { key: 'kb.fetch.empty' } : null }
      }
      /** Is this model real at the provider? One tiny call through the host, with the route's STORED key. Never throws. */
      const kbSheetProbe = async (route, id) => {
        try {
          const res = await kbMTimeout(fetch('/kybernos-models/models/probe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ route, model: id }) }), 45000)
          let out = null
          if (res !== null && res !== undefined && typeof res.json === 'function') { try { out = await res.json() } catch (e) { out = null } }
          return kbSheetProbeState(out)
        } catch (e) { return 'unknown' }
      }
      // KB-SHEET-ACTIONS-END
      // KB-DS-PURE-BEGIN
      // ── DeepSeek: the two adapters that live outside llm-pi-ai ──
      // Measured on DSH 0.2.0-rc.2 (dsh-client-ui-settings-models): `deepseek-official` is the namespace `llm-deepseek` (an API
      // key under the profile's own `apiKeyEnv`, default DEEPSEEK_API_KEY; a base URL; a model catalog) and `deepseek-account`
      // is `llm-deepseek-account` (the catalog only: it signs in with the user's account). The namespace IS the profile (its
      // settings path is empty). The catalog `models` is replaced as ONE array: the first edit materializes every inherited row
      // into a user override, with the fields this page does not show (description, systemPromptUpdate, toolUpdate…), and
      // Restore removes the override instead of copying the defaults into it.
      const KB_DS_NS = ['llm-deepseek', 'llm-deepseek-account']
      const kbDsObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
      const kbDsScale = { k: 1e3, m: 1e6 }
      /** "256K", "1M", "131072" → a count; blank → undefined (inherit); anything else → NaN. Decimal suffixes, like the native page. Pure. */
      const kbDsParseCapacity = (text) => {
        const t = String(text === undefined || text === null ? '' : text).trim()
        if (t === '') return undefined
        const m = /^(\d+(?:\.\d+)?)([km])?$/i.exec(t)
        if (m === null) return NaN
        const scaled = Number(m[1]) * (m[2] === undefined ? 1 : kbDsScale[m[2].toLowerCase()])
        const rounded = Math.round(scaled)
        return Math.abs(scaled - rounded) < 1e-6 ? rounded : scaled
      }
      /** The shortest spelling that survives a round trip through the parser. Pure. */
      const kbDsFormatCapacity = (n) => {
        if (!Number.isInteger(n) || n <= 0) return String(n)
        if (n % 1e6 === 0) return String(n / 1e6) + 'M'
        if (n % 1e3 === 0) return String(n / 1e3) + 'K'
        return String(n)
      }
      /** Catalog rows as records, every field kept. Pure. */
      const kbDsRows = (value) => (Array.isArray(value) ? value.map((e) => (kbDsObj(e) ? { ...e } : {})) : [])
      /** The first invalid row — { index, key } — by the adapter's own rules, or null. Pure. */
      const kbDsValidate = (rows) => {
        const seen = new Set()
        const list = Array.isArray(rows) ? rows : []
        for (let index = 0; index < list.length; index += 1) {
          const r = list[index]
          const id = typeof r.id === 'string' ? r.id.trim() : ''
          if (id === '') return { index, key: 'kb.ds.err.id' }
          if (seen.has(id)) return { index, key: 'kb.ds.err.dup' }
          seen.add(id)
          if (r.name !== undefined && (typeof r.name !== 'string' || r.name === '')) return { index, key: 'kb.ds.err.name' }
          if (r.contextWindow !== undefined && !(Number.isInteger(r.contextWindow) && r.contextWindow > 0)) return { index, key: 'kb.ds.err.ctx' }
          if (r.maxTokens !== undefined && !(Number.isInteger(r.maxTokens) && r.maxTokens > 0)) return { index, key: 'kb.ds.err.max' }
        }
        return null
      }
      /** Rows as they are written: ids trimmed, an empty name or an unset capacity removed, every other field untouched. Pure. */
      const kbDsCleanRows = (rows) => (Array.isArray(rows) ? rows : []).map((r) => {
        const o = { ...r, id: String(r.id).trim() }
        for (const k of ['name', 'contextWindow', 'maxTokens']) if (o[k] === undefined || o[k] === '') delete o[k]
        return o
      })
      const kbDsHasImage = (r) => Array.isArray(r.inputModalities) && r.inputModalities.indexOf('image') >= 0
      /** Image input on or off; text stays. Pure. */
      const kbDsSetImage = (r, on) => {
        const base = Array.isArray(r.inputModalities) && r.inputModalities.length > 0 ? r.inputModalities.filter((x) => x !== 'image') : ['text']
        return { ...r, inputModalities: on === true ? base.concat(['image']) : base }
      }
      /** The user layer after the edit. `d.url` is undefined for the account adapter (it has no endpoint to set). Pure. */
      const kbDsEditProfile = (user, d) => {
        const next = { ...(kbDsObj(user) ? user : {}) }
        if (d.url !== undefined) {
          const url = String(d.url).trim().replace(/\/+$/, '')
          if (url === '') delete next.baseURL
          else next.baseURL = url
        }
        if (d.restoreModels === true) delete next.models
        else if (d.touched === true) next.models = kbDsCleanRows(d.rows)
        return next
      }
      /** The credential reference of the official adapter: the one its profile names, else the derived one. Pure. */
      const kbDsKeyRef = (value) => (kbDsObj(value) && typeof value.apiKeyEnv === 'string' && value.apiKeyEnv !== '' ? value.apiKeyEnv : 'DEEPSEEK_OFFICIAL_API_KEY')
      /** The host's plugin row of a built-in provider (`{ entryIds, present, enabled }`), or null when the host half does
       *  not know it — no route yet, no pluginManager, or a profile that never declared the row. Pure. */
      const kbDsBaseRow = (rows, provider) => (kbDsObj(rows) && kbDsObj(rows[provider]) ? rows[provider] : null)
      /** Whether the host's Loader lists the built-in provider's row at all (a profile may not declare it): only then is
       *  there something to switch, and only then does a switched-off provider get a card of its own. Pure. */
      const kbDsBaseKnown = (rows, provider) => {
        const row = kbDsBaseRow(rows, provider)
        return row !== null && row.present === true
      }
      /** Whether the built-in provider is switched off: only a row the Loader lists AND reports disabled counts. A row
       *  absent from the profile is not « disabled » — the card simply has nothing to switch. Pure. */
      const kbDsBaseOff = (rows, provider) => kbDsBaseKnown(rows, provider) && kbDsBaseRow(rows, provider).enabled !== true
      // KB-DS-PURE-END
      // KB-DS-ACTIONS-BEGIN
      /** The two DeepSeek cards: [{ ns, provider, name }], from the engine's directory when it has them, else the defaults.
       *  `base` is the host's plugin-row state: a provider switched off has no settings namespace left (the row is unmounted),
       *  so its card is kept from there to be switched back on. Pure. */
      const kbDsCardsOf = (ds, dir, base) => {
        const defaults = { 'llm-deepseek': { provider: 'deepseek-official', name: 'DeepSeek' }, 'llm-deepseek-account': { provider: 'deepseek-account', name: 'DeepSeek Account' } }
        const known = (ns) => ds[ns] !== undefined || kbDsBaseKnown(base, defaults[ns].provider)
        return KB_DS_NS.filter(known).map((ns) => {
          const e = (Array.isArray(dir) ? dir : []).filter((x) => x.ns === ns)[0]
          return { ns, provider: e !== undefined && e.provider !== '' ? e.provider : defaults[ns].provider, name: e !== undefined && e.name !== '' ? e.name : defaults[ns].name }
        })
      }
      /** Save a DeepSeek edit: only changed keys are written, against that namespace's own revision; a typed key goes to the
       *  credential store under the profile's reference (official adapter only). */
      const kbDsSave = async (ns, d) => {
        const api = kbMApi()
        if (api === null || api.settings === null) throw new Error(m('kb.models.error.remote'))
        if (KBM.writable !== true) throw new Error(m('kb.models.error.readonly'))
        const view = KBM.ds[ns]
        if (view === undefined) throw new Error(m('kb.models.error.remote'))
        if (d.restoreModels !== true && d.touched === true) {
          const bad = kbDsValidate(d.rows)
          if (bad !== null) throw new Error(m('kb.ds.err.row', { n: bad.index + 1, why: m(bad.key) }))
        }
        if (d.url !== undefined && String(d.url).trim() !== '' && !kbPvUrlOk(d.url)) throw new Error(m('kb.pv.err.url'))
        const next = kbDsEditProfile(view.user, d)
        const ops = kbPvDiffOps([], view.user, next)
        if (ops.length > 0) {
          const resp = await kbMMutateRetry(api, ops, ns)
          await kbMJournal({ niveau: 'settings', route: ns, champ: 'deepseek', op: 'edit', chemin: [ns], ok: resp.ok === true })
          if (resp.ok !== true) throw new Error(kbMErrText(resp))
        }
        let keyOk = null
        if (ns === 'llm-deepseek' && String(d.key || '').trim() !== '') keyOk = await kbPvCredential(api, kbDsKeyRef(view.value), String(d.key).trim())
        await kbMLoad()
        return { changed: ops.length, keyOk }
      }
      /** Is the official adapter's key stored? One `credentials.describe`; a missing dot is better than a failed load. */
      const kbMLoadDsKey = async (api) => {
        const view = KBM.ds['llm-deepseek']
        KBM.dsKey = { ref: view === undefined ? '' : kbDsKeyRef(view.value), configured: null }
        const cr = api.credentials
        if (view === undefined || cr === null || cr === undefined || typeof cr.describe !== 'function') return
        try {
          const r = await kbMTimeout(cr.describe([KBM.dsKey.ref]), 8000)
          const v = r !== null && r !== undefined && r.ok === true && kbDsObj(r.value) ? r.value : {}
          if (kbDsObj(v[KBM.dsKey.ref]) && typeof v[KBM.dsKey.ref].configured === 'boolean') KBM.dsKey.configured = v[KBM.dsKey.ref].configured
        } catch (e) { /* unknown stays unknown */ }
      }
      /** The host's plugin-row state of the built-in providers. An older host half answers 404 (the route does not exist yet)
       *  and a profile without pluginManager answers 501: both mean « this page cannot switch them yet », so the switches stay
       *  disabled with the host note — never an error the page cannot act on. */
      const kbMLoadBase = async () => {
        try {
          const b = await kbMParkCall('base')
          KBM.baseRows = b !== null && b !== undefined && kbDsObj(b.rows) ? b.rows : {}
          KBM.baseHost = true
        } catch (e) { KBM.baseRows = {}; KBM.baseHost = false }
      }
      /** Switch a built-in provider on or off: the host persists `disabled:` in the profile patch and reloads the row live, so
       *  the page rereads both halves afterwards (a disabled row has no settings namespace left). Throws the host's error code. */
      const kbBaseSet = async (slug, enabled) => {
        await kbMParkCall('base', { slug, enabled: enabled === true })
        await kbMLoad()
      }
      // KB-DS-ACTIONS-END
      /** A `models[i]`/`modelOverrides.<id>` entry → the panel's control keys.
       *  Only the PRESENT keys appear: that is what makes
       *  an override visible. */
      const kbMControlsFromEntry = (entry) => {
        const out = {}
        if (entry === null || entry === undefined || typeof entry !== 'object' || Array.isArray(entry) === true) return out
        if (typeof entry.name === 'string') out.name = entry.name
        if (typeof entry.contextWindow === 'number') out.context = String(entry.contextWindow)
        if (typeof entry.maxTokens === 'number') out.outputLimit = String(entry.maxTokens)
        if (Array.isArray(entry.input)) {
          out.textIn = entry.input.indexOf('text') >= 0
          out.vision = entry.input.indexOf('image') >= 0
        }
        if (entry.reasoningEfforts !== undefined) out.reasoning = entry.reasoningEfforts !== false
        if (entry.__inputImplicite !== undefined) out.__inputImplicite = entry.__inputImplicite
        return out
      }

      /** A model's external notes: a read of a snapshot held by the host
       *  (two public pages, 24 h disk cache). Best-effort: an unavailable catalogue
       *  never blocks the controls, it leaves the section empty. */
      const kbMScoresLoad = async (mo, force) => {
        const key = kbMKey(mo)
        if (key === null) { mo.scores = null; mo.scoresFailed = false; kbmNotify(); return false }
        mo.scoresLoading = true
        kbmNotify()
        try {
          let url = '/kybernos-models/scores?key=' + encodeURIComponent(key)
          if (typeof mo.remote.name === 'string' && mo.remote.name.length > 0) url += '&name=' + encodeURIComponent(mo.remote.name)
          else if (typeof mo.name === 'string' && mo.name.length > 0) url += '&name=' + encodeURIComponent(mo.name)
          if (force === true) url += '&force=1'
          const res = await fetch(url, { headers: { accept: 'application/json' } })
          const body = await res.json()
          mo.scoresLoading = false
          if (body === null || body.ok !== true) { mo.scores = null; mo.scoresFailed = true; kbmNotify(); return false }
          mo.scoresFailed = false
          mo.scores = {
            at: body.at === undefined ? null : body.at,
            stale: body.stale === true,
            labels: body.labels === undefined || body.labels === null ? {} : body.labels,
            aa: body.aa === undefined ? null : body.aa,
            benchlm: body.benchlm === undefined ? null : body.benchlm,
          }
          KBM.scoresAt = body.at === undefined ? null : body.at
          KBM.scoresRunning = body.running === true
          // A newer snapshot than the one the Score column was read from: read the column again.
          if (KBM.scoreAtSeen !== KBM.scoresAt) { KBM.scoreAtSeen = KBM.scoresAt; KBM.scoreLoaded = false }
          kbmNotify()
          return true
        } catch (e) {
          mo.scoresLoading = false
          mo.scores = null
          mo.scoresFailed = true
          kbmNotify()
          return false
        }
      }
      /** Triggers the read of the two catalogues, in the background. The answer
       *  leaves right away: a ~4 MB scrape never makes the screen wait.
       *  Called by a row's synchronisation, it coalesces — the « Sync N » button
       *  asks for it N times, the network once. */
      /** The headline score of every listed model, in ONE call (the badge, the filter and the sort of the Models tab). Best-effort: a host
       *  without the route, or with no snapshot yet, leaves the column empty. */
      const kbMScoreListLoad = async (force) => {
        if (KBM.live !== true || KBM.models.length === 0) return false
        if (KBM.scoreLoaded === true && force !== true) return false
        KBM.scoreLoaded = true
        try {
          const res = await fetch('/kybernos-models/scores/list', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ models: KBM.models.filter((mo) => mo.route !== '' && mo.id !== '').map((mo) => ({ key: mo.route + '/' + mo.id, name: mo.name })) }),
          })
          const body = await res.json()
          // A host without the route (not restarted) or an unreadable answer: no column, and no new try on every render.
          if (body === null || body.ok !== true || body.scores === null || typeof body.scores !== 'object') return false
          KBM.scoreOf = body.scores
          KBM.scoreAtSeen = body.at === undefined ? null : body.at
          kbmNotify()
          return true
        } catch (e) { return false }
      }
      /** « Load model scores »: the person asks the host to read the two catalogues, we wait for the read to end, then the Score column is
       *  read once more. Without a snapshot the Models tab shows no score at all, so this is the way in (nothing is read before the click). */
      const kbMScoresStart = async () => {
        if (KBM.live !== true || KBM.scoresRunning === true) return false
        const started = await kbMScoresRefresh(true)
        if (started === null) return false
        // The host answers right away and goes on in the background: look at its status until the job is over (two minutes at most).
        for (let i = 0; i < 80; i += 1) {
          await new Promise((r) => setTimeout(r, 1500))
          let st = null
          try { st = await (await fetch('/kybernos-models/scores/status')).json() } catch (e) { st = null }
          if (st !== null && typeof st === 'object' && (st.job === null || st.job === undefined || st.job.running !== true)) break
        }
        KBM.scoresRunning = false
        KBM.scoreLoaded = false
        kbmNotify()
        return kbMScoreListLoad(true)
      }
      const kbMScoresRefresh = async (force) => {
        if (force !== true) {
          if (KBM.scoresRunning === true) return null
          if (typeof KBM.scoresAskedAt === 'number' && (Date.now() - KBM.scoresAskedAt) < 60000) return null
        }
        KBM.scoresAskedAt = Date.now()
        try {
          const res = await fetch('/kybernos-models/scores/sync', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ force: force === true }),
          })
          const body = await res.json()
          KBM.scoresRunning = body !== null && body.running === true && body.started === true
          kbmNotify()
          return body
        } catch (e) { return null }
      }

      /** Prefill: the models.dev index of the host half (one fetch for
       *  all, 6 h disk cache). No invention: no match →
       *  no values, and the panel says so. */
      const kbMSyncLive = async (mo) => {
        if (mo.route === '' || mo.id === '') { mo.synced = true; mo.remote = {}; mo.error = m('kb.models.error.nokey'); kbmNotify(); return false }
        if (mo.loading === true) return false
        mo.loading = true
        mo.error = null
        kbmNotify()
        try {
          const res = await fetch('/kybernos-models/modelsdev?route=' + encodeURIComponent(mo.route) + '&id=' + encodeURIComponent(mo.id), { headers: { accept: 'application/json' } })
          const body = await res.json()
          mo.loading = false
          mo.synced = true
          if (body !== null && body.ok === false) {
            // The index being unavailable is NOT « unknown model »: say it right.
            mo.remote = {}
            mo.synced = false
            mo.error = body.error === 'modelsdev-unavailable' ? m('kb.models.error.index') : (m('kb.models.error.reseau') + sep() + String(body.error === undefined ? 'inconnu' : body.error))
            KBM.syncFailAt = Date.now()
          } else if (body !== null && body.match !== null && body.match !== undefined) {
            mo.remote = Object.assign({}, body.match)
            mo.stale = body.stale === true
            mo.error = null
            KBM.syncAt = Date.now()
            KBM.syncFailAt = null
          } else {
            mo.remote = {}
            mo.error = m('kb.models.error.nomatch')
            // The index answered: « no match » is an answer, not a failure.
            KBM.syncAt = Date.now()
            KBM.syncFailAt = null
          }
          kbmNotify()
          return true
        } catch (e) {
          mo.loading = false
          mo.synced = false
          mo.error = m('kb.models.error.reseau') + sep() + String(e && e.message ? e.message : e)
          KBM.syncFailAt = Date.now()
          kbmNotify()
          return false
        }
      }
      /** One background pass: every model not read yet, four at a time. The host's cached index only; the scores are not asked. */
      const kbMSyncBackground = async () => {
        if (KBM.live !== true || KBM.syncRunning === true) return
        const todo = kbSyncTodo(KBM.models)
        if (todo.length === 0) return
        KBM.syncRunning = true
        KBM.syncDone = 0
        KBM.syncTotal = todo.length
        kbmNotify()
        let next = 0
        const worker = async () => {
          while (next < todo.length) {
            const mo = todo[next]
            next += 1
            try { await kbMSyncLive(mo) } catch (e) { /* the row says why; the pass goes on */ }
            KBM.syncDone += 1
          }
        }
        try { await Promise.all(Array.from({ length: Math.min(KB_SYNC_PARALLEL, todo.length) }, worker)) } finally {
          KBM.syncRunning = false
          kbmNotify()
        }
      }
      // ── OUR surface: a NEW menu in Settings ───────────────────────
      // Decision P3b (23/09/2026): the catalogue stops being a tenant of
      // the harness's « Settings → Models » page.
      // Revision of 24/09/2026, on the user's request (« it must be in
      // Settings, a new Menu »): the surface is no longer a sidebar
      // entry, it is a Settings SECTION — the sidebar
      // becomes native again, and the catalogue goes where it is looked for.
      //
      // The seat is `settings.section`, the very one the package
      // `dsh-client-ui-settings-models` occupies (`id: 'models'`, `order: 10`):
      // we take our own id and come after its.
      const SURFACE_ID = 'kybernos-models'
      /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }
      const ModelsGlyph = (props) => Ic(
        'key',
        props !== null && typeof props === 'object' && typeof props.size === 'number' ? props.size : 18)
      // KB-SCREEN-SEAM-BEGIN
      // ── The module « AI Providers & Models » (screens/models.html of kybernos-db) ───────────────────────
      // It reads and writes through `window.__KB_MODEL_SCREEN__(op, args)`: the same reads and writes as the page above, told as plain records. A refusal is thrown as a
      // sentence the screen shows. `say(fr, en)` gives the few sentences of this part in the language of the app.
      const kbsSay = (fr, en) => (kbIsFr() ? fr : en)
      // What the page above keeps in its drawers: the lists the providers answered (so that a model turned off stays in sight), the subscriptions, the workers, the services of the calls.
      const KBS = { cands: {}, readAt: {}, bad: {}, bare: {}, subs: {}, extra: {}, extraScore: {}, workers: null, profile: null, gpu: null, calls: null, cloud: null, ready: false, busy: null, at: 0 }
      // A subscription and the key of the same maker are one provider with two ways in. The record takes the id of the maker.
      const KBS_MAKER = { 'claude-local': 'anthropic', 'openai-codex': 'openai', 'gemini-local': 'google', 'qwen-local': 'alibaba', 'opencode-local': 'opencode' }
      const KBS_NAME = { anthropic: 'Claude', openai: 'ChatGPT', google: 'Gemini', alibaba: 'Qwen', opencode: 'OpenCode', 'agy-local': 'Antigravity', 'hermes-local': 'Hermes', 'zcode-local': 'ZCode' }
      const KBS_WORKER = { 'claude-local': 'claude-code', 'openai-codex': 'codex', 'agy-local': 'agy' }
      const kbsMaker = (route) => { const r = kbProvOf(route); return Object.prototype.hasOwnProperty.call(KBS_MAKER, r) ? KBS_MAKER[r] : r }
      const kbsSubsOf = (id) => subscriptions.filter((s) => s.id === id || KBS_MAKER[s.id] === id)[0] || null
      const kbsWorkerOf = (sub) => (sub === chatRoute ? KBS_WORKER[chatRoute] : (KBS_WORKER[sub] || (subscriptionFor(sub) || {}).worker || null))
      const kbsRow = (sub) => (Array.isArray(KBS.workers) ? KBS.workers.filter((w) => w.id === kbsWorkerOf(sub))[0] || null : null)
      const kbsJson = async (path, body) => {
        try {
          const res = await fetch(path, body === undefined ? { cache: 'no-store', headers: { accept: 'application/json' } } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
          return await res.json()
        } catch (e) { return null }
      }
      // One ordered chain per subscription and for the GPU provider. A status probe that started before a write,
      // or an older read, can therefore never overwrite the newer answer; identical warm probes are coalesced.
      const KBS_SUB_CHAIN = {}
      const KBS_STATUS_PROM = {}
      let KBS_GPU_CHAIN = Promise.resolve()
      const kbsOnGpuChain = (fn) => {
        const p = KBS_GPU_CHAIN.catch(() => {}).then(fn)
        KBS_GPU_CHAIN = p.catch(() => {})
        return p
      }
      // Every GPU state read or write (summary, load, save, detail) goes through the same chain, in the order it was asked:
      // an older load can never overwrite a newer summary or save.
      const kbsGpuSummary = async () => {
        const sum = await kbsJson('/kybernos-cloud/gpu/provider?summary=1')
        if (sum === null || sum.ok !== true) { KBS.gpu = null; return null }
        KBS.gpu = { ...sum, models: KBS.gpu !== null && Array.isArray(KBS.gpu.models) ? KBS.gpu.models : [], selected: KBS.gpu !== null && Array.isArray(KBS.gpu.selected) ? KBS.gpu.selected : [] }
        return KBS.gpu
      }
      const kbsGpuRefresh = () => kbsOnGpuChain(async () => {
        await kbsGpuSummary()
        if (KBS.gpu !== null && KBS.gpu.enabled === true) {
          try { KBS.gpu = await gpuRequest('load') } catch (e) { /* the summary stands */ }
        }
        kbmNotify()
        try { kbsList() } catch (e) { /* the view went away */ }
        return KBS.gpu
      })
      const kbsSub = async (provider, action, more) => {
        const run = (KBS_SUB_CHAIN[provider] || Promise.resolve()).catch(() => {}).then(async () => {
          const data = await kbsJson('/kybernos-models/subscriptions', { provider, action, ...(more || {}) })
          if (data === null || data.ok !== true) {
            if (action === 'status') {
              const prev = kbPvIsObj(KBS.subs[provider]) ? KBS.subs[provider] : {}
              KBS.subs[provider] = { ...prev, connected: false, checked: false, error: true, at: Date.now() }
              kbmNotify()
            }
            throw new Error(m(action === 'status' ? 'kb.chat.error' : 'kb.sub.fail'))
          }
          KBS.subs[provider] = { ...data, at: Date.now() }
          kbmNotify()
          return KBS.subs[provider]
        })
        KBS_SUB_CHAIN[provider] = run.catch(() => {})
        return run
      }
      const kbsSubStatus = (provider) => {
        if (KBS_STATUS_PROM[provider] !== undefined) return KBS_STATUS_PROM[provider]
        const p = kbsSub(provider, 'status')
        KBS_STATUS_PROM[provider] = p
        p.finally(() => { if (KBS_STATUS_PROM[provider] === p) delete KBS_STATUS_PROM[provider] }).catch(() => {})
        return p
      }
      const kbsLogo = (id) => {
        if (id === chatRoute) return 'openai'
        const e = kbLogoEntree(id)
        if (e !== null) return e.id
        const s = logoSlugDe(id)
        return s === null ? '' : kbLogoLocalId(s, KB_CATALOGUE) || ''
      }
      const kbsCode = (route) => { const p = kbMOBJ(KBM.userProviders)[route]; const e = catDe(route); return kbPvKeyState(kbPvIsObj(p) ? p : undefined, e !== null ? e.env : undefined, KBM.keys) }
      const kbsMain = (p) => (KBM.routes.indexOf(p) >= 0 ? p : null)
      const kbsParked = (p) => KBM.parked.some((x) => x !== null && typeof x === 'object' && x.slug === p) && KBM.routes.indexOf(p) < 0
      const kbsDs = (p) => kbDsCardsOf(KBM.ds, KBM.dsDir, KBM.baseRows).filter((c) => c.provider === p)[0] || null

      // ── a model as a record ──
      const KBS_FACTS = LIMITS.concat(PRICING, META).map((f) => f.k)
      const kbsText = (v) => (v === undefined || v === null ? '' : String(v))
      const kbsModel = (mo, p, on, more) => {
        const under = (k) => (mo.remote[k] !== undefined ? mo.remote[k] : mo.baseCtl[k])
        const f = {}
        const pub = {}
        for (const k of KBS_FACTS) { f[k] = kbsText(kbmVal(mo, k)); pub[k] = kbsText(under(k)) }
        const cap = {}
        for (const c of CAPS) cap[c.k] = kbmVal(mo, c.k) === true
        // What the provider itself declares is not a correction of the person: only a value that differs from the public one, or that nothing public says, is.
        const ov = Object.keys(mo.ov).filter((k) => k !== 'name' && k.slice(0, 2) !== '__' && (kbmIsWired(k) !== true || (mo.remote[k] !== undefined && kbsText(mo.remote[k]) !== kbsText(mo.ov[k]))))
        const key = mo.route + '/' + mo.id
        const score = KBM.scoreOf[key] !== undefined ? KBM.scoreOf[key] : KBS.extraScore[key]
        return {
          id: key, route: mo.route, m: mo.id, p, plan: p === TOKEN_PASS, t: mo.name || mo.id, on: on === true, type: kbsText(kbmVal(mo, 'type')) || 'chat', made: mo.kind === 'creation', f, pub, cap, ov,
          levels: Array.isArray(mo.remote.reasoningLevels) ? mo.remote.reasoningLevels.slice() : [], known: Object.keys(mo.remote).length > 0, read: mo.synced === true, score: typeof score === 'number' ? score : null,
          price: mo.kind === 'creation' ? kbsText(mo.baseCtl.unitPrice) : '', unit: mo.kind === 'creation' ? kbsText(mo.baseCtl.unit) : '', free: kbModelTier(mo) === 'free',
          mine: false, fix: false, lock: true, error: mo.error || '', ...(more || {}),
        }
      }
      /** A model that is not a row of settings.yaml (a subscription, DeepSeek, one that is turned off): kept here so that what models.dev says of it is read once. */
      const kbsExtra = (route, id, name, base) => {
        const key = route + '/' + id
        if (KBS.extra[key] === undefined) KBS.extra[key] = kbmMakeModel({ route, id, name: name || id, kind: 'local', baseCtl: base || {} }, key)
        KBS.extra[key].name = name || id
        if (base) KBS.extra[key].baseCtl = base
        return KBS.extra[key]
      }
      const kbsCandBase = (c) => ({ ...(c.contextWindow !== undefined ? { context: String(c.contextWindow) } : {}), ...(c.maxTokens !== undefined ? { outputLimit: String(c.maxTokens) } : {}), ...(Array.isArray(c.input) ? { textIn: c.input.indexOf('text') >= 0, vision: c.input.indexOf('image') >= 0 } : {}) })
      /** Everything a provider serves or could serve, `on` telling the ones in the chat. */
      const kbsModelsOf = (p) => {
        const out = []
        const seen = new Set()
        const add = (r) => { if (seen.has(r.id) !== true) { seen.add(r.id); out.push(r) } }
        const locked = kbMParkBlock(p, KBM.userProviders, KBM.baseProviders) !== null
        for (const mo of KBM.models) {
          if (mo.id === '' || kbsMaker(mo.route) !== p) continue
          const mine = kbProvOf(mo.route) !== mo.route
          add(kbsModel(mo, p, true, { mine, fix: mo.kind !== 'creation', lock: mo.kind === 'creation' || (mine !== true && (locked || kbMParkBlock(mo.route, KBM.userProviders, KBM.baseProviders) !== null)) }))
        }
        const sub = kbsSubsOf(p)
        if (sub !== null && kbPvIsObj(KBS.subs[sub.id]) && Array.isArray(KBS.subs[sub.id].models)) {
          const st = KBS.subs[sub.id]
          const chosen = Array.isArray(st.selected) ? st.selected : []
          for (const x of st.models) if (kbPvIsObj(x) && typeof x.id === 'string') add(kbsModel(kbsExtra(sub.id, x.id, x.name), p, st.enabled === true && chosen.indexOf(x.id) >= 0, { lock: st.connected !== true, plan: true }))
        }
        const ds = kbsDs(p)
        if (ds !== null && KBM.ds[ds.ns] !== undefined) {
          const now = kbDsRows(kbMOBJ(KBM.ds[ds.ns].value).models)
          const all = now.concat(kbDsRows(kbMOBJ(KBM.ds[ds.ns].base).models).filter((r) => now.every((x) => x.id !== r.id)))
          for (const r of all) if (typeof r.id === 'string' && r.id !== '') add(kbsModel(kbsExtra(p, r.id, r.name, { ...kbsCandBase({ contextWindow: r.contextWindow, maxTokens: r.maxTokens }), textIn: true, vision: kbDsHasImage(r) }), p, now.indexOf(r) >= 0, { lock: KBM.writable !== true }))
        }
        if (p === 'kybernos-gpu' && kbPvIsObj(KBS.gpu) && Array.isArray(KBS.gpu.models)) {
          const chosen = Array.isArray(KBS.gpu.selected) ? KBS.gpu.selected : []
          for (const x of KBS.gpu.models) add(kbsModel(kbsExtra(p, x.id, x.name, kbsCandBase(x)), p, KBS.gpu.enabled === true && chosen.indexOf(x.id) >= 0, { lock: false }))
        }
        for (const route of [p].concat(p === 'openai' ? [chatRoute] : [])) {
          const cands = route === TOKEN_PASS ? kbsTokenPass().featured : (Array.isArray(KBS.cands[route]) ? KBS.cands[route] : [])
          // A provider that declares no list serves the ones its own catalogue describes.
          const bare = KBM.routes.indexOf(route) >= 0 && KBM.models.every((mo) => mo.route !== route)
          for (const c of cands) if (KBM.models.every((mo) => mo.id !== c.id || kbProvOf(mo.route) !== route)) add(kbsModel(kbsExtra(route, c.id, c.name, kbsCandBase(c)), p, bare && c.undescribed !== true, { lock: locked || KBM.routes.indexOf(route) < 0, fix: false }))
        }
        return out
      }

      // ── a provider as a record ──
      const kbsSubState = (id) => {
        if (id === chatRoute) return KBM.routes.indexOf(chatRoute) >= 0 ? 'ok' : (kbsParked(chatRoute) ? 'off' : 'none')
        const s = subscriptionFor(id)
        const row = kbsRow(id)
        if (s.tasksOnly === true) return row !== null && row.connexion === true ? 'ok' : (row !== null && row.installe === true ? 'todo' : 'none')
        if (KBM.local.indexOf(id) >= 0) { const st = KBS.subs[id]; return !kbPvIsObj(st) ? 'checking' : (st.connected === false ? 'todo' : 'ok') }
        const st = KBS.subs[id]
        return (kbPvIsObj(st) ? st.installed === true : row !== null && row.installe === true) ? 'todo' : 'none'
      }
      const kbsKeyState = (p) => {
        if (kbsParked(p)) return 'off'
        if (kbsMain(p) === null) return 'none'
        if (KBS.bad[p] === true) return 'bad'
        return kbsCode(p) === 'missing' ? 'todo' : 'ok'
      }
      const kbsProvider = (p, kind, st, more) => {
        const prof = kbMOBJ(kbMOBJ(KBM.userProviders)[p])
        const entry = catDe(p)
        const custom = kbsMain(p) !== null && pvIsCustom(p)
        const lock = kbsMain(p) === null ? null : kbMParkBlock(p, KBM.userProviders, KBM.baseProviders)
        return { id: p, t: KBS_NAME[p] || pvLabel(p), kind, st, use: 'text', logo: kbsLogo(p), url: typeof prof.baseURL === 'string' ? prof.baseURL : '', proto: typeof prof.api === 'string' ? prof.api : 'openai-completions', custom, key: kbsCode(p), route: kbsMain(p) !== null,
          doc: entry !== null && typeof entry.doc === 'string' ? entry.doc : '', lock: lock || '', sub: '', tasks: false, ways: [], note: '', quota: '', getKey: '', readAt: KBS.readAt[p] || 0, ...(more || {}) }
      }
      const kbsTokenPass = () => {
        const entry = catDe(TOKEN_PASS)
        if (!entry) return null
        const known = KBM.routes.concat(KBM.parked.map((x) => x.slug))
        const featured = entry.models || TOKEN_PASS_MODELS
        return { id: entry.id, entry, t: entry.nom, featured,
          description: kbsSay(`Pass API · ${featured.length} modèles phares`, `Token Pass · ${featured.length} featured models`),
          available: !known.includes(entry.id) && kbCompanionOf(entry.id, known) === null }
      }
      // Pool the logical API route regardless of price, never a subscription or a companion.
      const kbsCanPool = (route) => {
        if (!kbsMain(route) || route === chatRoute || KB_MANAGED_ROUTES.includes(route) || subscriptionFor(route)) return false
        if (kbProvOf(route) !== route || kbsDs(route) !== null || kbsCode(route) === 'none') return false
        return kbPvTier(route, kbMOBJ(KBM.userProviders)[route]) !== 'local'
      }
      const kbsProviders = () => {
        const out = []
        const done = new Set()
        const push = (x) => { if (done.has(x.id) !== true) { done.add(x.id); out.push(x) } }
        const cloud = kbPvIsObj(KBS.cloud) ? KBS.cloud : null
        const gone = cloud !== null && kbPvIsObj(cloud.state) && (cloud.state.models_off === true || cloud.models_off === true)
        if (cloud !== null || KBM.routes.indexOf('kybernos') >= 0) push(kbsProvider('kybernos', 'kyb', cloud !== null && cloud.connected !== true ? 'none' : (gone ? 'off' : 'ok'), { t: 'Kybernos Models', logo: '' }))
        if (kbPvIsObj(KBS.gpu)) push(kbsProvider('kybernos-gpu', 'kyb', KBS.gpu.connected === true && KBS.gpu.configured === true ? (KBS.gpu.enabled === true ? 'ok' : 'off') : 'none', { t: 'Kybernos GPU', logo: '' }))
        const best = (l) => ['bad', 'ok', 'checking', 'todo', 'off', 'none'].filter((s) => l.indexOf(s) >= 0)[0] || 'none'
        for (const s of [subscriptions[0], { id: chatRoute, app: 'Codex', nom: 'ChatGPT' }].concat(subscriptions.slice(2), [subscriptions[1]])) {
          const maker = KBS_MAKER[s.id]
          const p = maker || s.id
          const free = maker !== undefined ? KB_FREE_KEYS.filter((e) => e.id === maker)[0] : undefined
          const ways = [{ k: 'sub', id: s.id, app: s.app, st: kbsSubState(s.id) }].concat(maker === undefined ? [] : [{ k: 'api', id: maker, app: '', st: kbsKeyState(maker) }])
          push(kbsProvider(p, 'sub', best(ways.map((w) => w.st)), { sub: s.id, app: s.app, worker: kbsWorkerOf(s.id) || '', tasks: kbsRow(s.id) !== null, tasksOnly: s.tasksOnly === true, ways, logo: s.id === 'zcode-local' ? kbsLogo('zai') : kbsLogo(p), getKey: free !== undefined ? free.cle : '', freeKey: free !== undefined }))
        }
        for (const c of kbDsCardsOf(KBM.ds, KBM.dsDir, KBM.baseRows)) {
          const off = kbDsBaseOff(KBM.baseRows, c.provider)
          const own = c.ns === 'llm-deepseek'
          push(kbsProvider(c.provider, own ? 'key' : 'dsh', off ? 'off' : (own && KBM.dsKey.configured === false ? (KBS.bad[c.provider] === true ? 'bad' : 'none') : 'ok'), { t: own ? 'DeepSeek' : c.name, logo: kbsLogo('deepseek'), ds: c.ns, route: true,
            key: own ? (KBM.dsKey.configured === true ? 'ok' : (KBM.dsKey.configured === false ? 'missing' : 'unknown')) : 'none', url: own ? kbsText(kbMOBJ(kbMOBJ(KBM.ds[c.ns]).value).baseURL) : '', noOff: kbDsBaseKnown(KBM.baseRows, c.provider) !== true, doc: 'https://platform.deepseek.com' }))
        }
        const mine = kbProvRoutes().filter((r) => KB_MANAGED_ROUTES.indexOf(r) < 0 && r !== chatRoute)
        for (const p of mine) push(kbsProvider(p, { local: 'local', free: 'free' }[kbPvTier(p, kbMOBJ(KBM.userProviders)[p])] || 'key', kbsKeyState(p)))
        for (const x of kbMParkedShown(KBM.parked, KBM.routes)) if (KBS_MAKER[x.slug] === undefined && kbCompanionOf(x.slug, KBM.routes.concat(KBM.parked.map((y) => y.slug))) === null) push(kbsProvider(x.slug, { local: 'local', free: 'free' }[kbPvTier(x.slug, {})] || 'key', 'off'))
        const tp = kbsTokenPass()
        if (tp && tp.available) push(kbsProvider(tp.id, 'key', 'none', { key: 'missing', url: tp.entry.url }))
        for (const e of KB_FREE_KEYS) push(kbsProvider(e.id, 'free', 'none', { t: e.nom }))
        for (const x of out) {
          if (tp && x.id === tp.id) Object.assign(x, { t: tp.t, description: tp.description, featured: tp.featured, logo: kbsLogo(tp.id) || 'vercel', plan: true })
          x.pool = kbsCanPool(x.id)
          const e = KB_FREE_KEYS.filter((y) => y.id === x.id)[0]
          if (e !== undefined && x.kind === 'free') { x.quota = m('kb.fk.' + e.id + '.quota'); x.note = m('kb.fk.' + e.id + '.note'); x.getKey = e.cle }
        }
        const calls = kbPvIsObj(KBS.calls) ? KBS.calls : null
        for (const s of calls !== null && Array.isArray(calls.keyServices) ? calls.keyServices : []) {
          const word = (v) => (kbPvIsObj(v) ? v[kbIsFr() ? 'fr' : 'en'] || v.en || '' : String(v || ''))
          const fields = (Array.isArray(s.fields) ? s.fields : []).map((f) => ({ name: f.name, label: word(f.label) || f.name, secret: f.kind === 'secret', set: kbPvIsObj(calls.keys) && kbPvIsObj(calls.keys[f.name]) && calls.keys[f.name].set === true }))
          push(kbsProvider('call-' + s.id, 'call', fields.length > 0 && fields.every((f) => f.set) ? 'ok' : (fields.some((f) => f.set) ? 'todo' : 'none'), { t: word(s.name) || s.id, note: word(s.note), call: s.id, use: { listen: 'voice', speak: 'voice', face: 'face', line: 'line' }[s.slot] || 'voice', logo: kbsLogo(s.id), fields, test: Boolean(s.test), doc: typeof s.url === 'string' ? s.url : '', key: '' }))
        }
        return out
      }
      const kbsList = () => {
        const provs = kbsProviders()
        const mods = []
        // A model shows once, under the provider it answers for.
        for (const p of provs) if (p.use === 'text' && p.st !== 'none') for (const x of kbsModelsOf(p.id)) mods.push(x)
        return { ready: KBS.ready === true && KBM.loading !== true, error: KBM.loadError || '', writable: KBM.writable !== false, provs, mods, syncAt: KBM.syncAt || 0, scoresAt: kbsText(KBM.scoresAt || KBM.scoreAtSeen), scoresBusy: KBM.scoresRunning === true,
          catalogue: KB_CATALOGUE.length, account: kbPvIsObj(KBS.cloud) ? { connected: KBS.cloud.connected === true, state: kbMOBJ(KBS.cloud.state) } : null, gpu: KBS.gpu, protos: PV_PROTOS.map((x) => x[0]), profile: KBS.profile || '' }
      }
      const kbsScoresExtra = async () => {
        const l = Object.values(KBS.extra).filter((mo) => KBS.extraScore[mo.route + '/' + mo.id] === undefined)
        if (l.length === 0) return
        const alias = (r) => KBS_MAKER[r] || (/^deepseek-/.test(r) ? 'deepseek' : r)
        const body = await kbsJson('/kybernos-models/scores/list', { models: l.map((mo) => ({ key: alias(mo.route) + '/' + mo.id, name: mo.name })) })
        if (body === null || body.ok !== true || !kbPvIsObj(body.scores)) return
        for (const mo of l) KBS.extraScore[mo.route + '/' + mo.id] = body.scores[alias(mo.route) + '/' + mo.id] === undefined ? null : body.scores[alias(mo.route) + '/' + mo.id]
        kbmNotify()
      }
      /** What models.dev knows of the models kept here, under the name of their maker (four at a time, from the index of the host). */
      const kbsSyncExtra = async () => {
        const todo = Object.values(KBS.extra).filter((mo) => mo.synced !== true && mo.loading !== true && mo.tried !== true)
        let next = 0
        const one = async () => {
          while (next < todo.length) {
            const mo = todo[next]
            next += 1
            mo.tried = true
            const route = KBS_MAKER[mo.route] || (/^deepseek-/.test(mo.route) ? 'deepseek' : mo.route)
            const body = await kbsJson('/kybernos-models/modelsdev?route=' + encodeURIComponent(route) + '&id=' + encodeURIComponent(mo.id))
            if (body !== null && body.ok !== false) { mo.synced = true; mo.remote = kbPvIsObj(body.match) ? { ...body.match } : {} }
          }
        }
        if (todo.length > 0) { await Promise.all([one(), one(), one(), one()]); kbmNotify() }
      }
      /** What the page above asks for card by card, read together when the module opens, then at most once a minute unless `force`. */
      const kbsRead = async (force) => {
        if (KBS.busy !== null) return KBS.busy
        if (force !== true && KBS.ready === true && !KBM.loadError && !kbMLoading && Date.now() - KBS.at < 60000) return true
        KBS.busy = (async () => {
          const snapshot = kbMLoading || (force === true || KBM.loadError || KBM.writable === null ? kbMLoad() : Promise.resolve())
          const [workers, calls, cloud] = await Promise.all([kbsJson('/kybernos-workers/state'), kbsJson('/kybernos-call/status'), kbsJson('/kybernos-cloud/status'),
            KB_CATALOGUE === PROV_CATALOG ? kbQuickCatalogue() : null, snapshot])
          KBS.workers = workers !== null && workers.ok === true && Array.isArray(workers.workers) ? workers.workers : null
          KBS.profile = workers !== null && typeof workers.profil === 'string' ? workers.profil : null
          KBS.calls = calls !== null && calls.ok !== false ? calls : null
          KBS.cloud = cloud !== null && cloud.ok === true ? cloud : null
          // The summary is tiny and its presence decides whether a cold deep link to the GPU provider resolves;
          // only the catalogue load and everything else stay in the background.
          if (KBS.gpu === null) { try { await kbsOnGpuChain(kbsGpuSummary) } catch (e) { /* the GPU card waits for a later read */ } }
          // A provider that declares no list: the engine's own catalogue says what it serves.
          const declared = new Set(KBM.models.map((mo) => mo.route))
          const bare = KBM.routes.filter((route) => route !== TOKEN_PASS && !declared.has(route) && KBS.bare[route] !== true)
          KBS.ready = true
          KBS.at = Date.now()
          kbmNotify()
          kbsList()
          // First paint must not wait for CLI probes, the GPU catalogue or engine discovery: let them fill in, then redraw.
          void kbsGpuRefresh().catch(() => { /* the GPU card stays absent */ })
          if (KBM.local.length > 0) {
            void Promise.all(KBM.local.map((id) => kbsSubStatus(id).catch(() => null))).then(() => { kbmNotify(); try { kbsList() } catch (e) { /* the view went away */ } })
          }
          for (const route of bare) {
            KBS.bare[route] = true
            void kbFetchEngine(kbMApi(), { provider: route }).then((out) => {
              if (out !== null && out.kind === 'found' && KBS.cands[route] === undefined) KBS.cands[route] = out.models
              kbmNotify(); try { kbsList() } catch (e) { /* the view went away */ }
            }).catch(() => { /* the provider list stays as it is */ })
          }
          void kbMScoreListLoad(force === true)
          void kbMSyncBackground()
          void kbsSyncExtra()
          void kbsScoresExtra()
          return true
        })().finally(() => { KBS.busy = null })
        return KBS.busy
      }

      // ── what a provider says when it is asked ──
      const kbsProbe = async (p, key) => {
        const d = { ...pvEditDraft(p), key: key || '' }
        const res = await kbSheetCheck(kbMApi(), kbFetchProbe(p, d), { keyed: key !== '' || kbsCode(p) === 'ok' })
        if (key === '' && kbsMain(p) !== null) KBS.bad[p] = res.ck === 'refused'
        if (res.cands !== null) { KBS.cands[p] = res.cands; KBS.readAt[p] = Date.now() }
        kbmNotify()
        return { ck: res.ck, n: res.cands === null ? 0 : res.cands.length, error: res.err ? m(res.err.key, res.err.vars) : '' }
      }
      const kbsRefuse = (r) => { throw new Error(kbsSay('Le fournisseur refuse cette clé' + (r.status ? ' (' + r.status + ')' : ''), 'The provider refuses this key' + (r.status ? ' (' + r.status + ')' : ''))) }
      /** Writes the models a provider shows in the chat. `next(pick, list)` changes the ticks. */
      const kbsPick = async (route, next) => {
        const served = new Set(KBM.models.filter((mo) => mo.route === route).map((mo) => mo.id))
        const own = KBM.models.filter((mo) => mo.route === route).map((mo) => ({ id: mo.id, name: mo.name !== mo.id ? mo.name : undefined }))
        const cands = Array.isArray(KBS.cands[route]) ? KBS.cands[route].slice() : []
        for (const o of own) if (cands.every((c) => c.id !== o.id)) cands.push(o)
        if (served.size === 0) for (const c of cands) if (c.undescribed !== true) served.add(c.id)
        const pick = {}
        for (const id of served) pick[id] = true
        next(pick, cands)
        if (Object.keys(pick).length === 0) throw new Error(kbsSay('Garde au moins un modèle, ou éteins le fournisseur', 'Keep at least one model, or turn the provider off'))
        KBS.cands[route] = cands
        const d = { ...pvEditDraft(route), cands, pick }
        return kbPvSaveSmart(route, { ...d, models: kbSheetModels(d) })
      }
      const kbsShow = async (ids, on) => {
        const by = {}
        for (const id of ids) { const i = id.indexOf('/'); const r = id.slice(0, i); if (by[r] === undefined) by[r] = []; by[r].push(id.slice(i + 1)) }
        for (const route of Object.keys(by)) {
          const l = by[route]
          if (route === 'kybernos-gpu') { await kbsGpu((s) => (on ? s.concat(l.filter((x) => s.indexOf(x) < 0)) : s.filter((x) => l.indexOf(x) < 0))); continue }
          if (subscriptionFor(route)) {
            const st = await kbsSub(route, 'status')
            const sel = on ? st.selected.concat(l.filter((x) => st.selected.indexOf(x) < 0)) : st.selected.filter((x) => l.indexOf(x) < 0)
            if (sel.length === 0) throw new Error(kbsSay('Garde au moins un modèle, ou éteins le fournisseur', 'Keep at least one model, or turn the provider off'))
            await kbsSub(route, 'save', { enabled: true, selected: sel }); await kbMLoad(); continue
          }
          const ds = kbsDs(route)
          if (ds !== null) {
            const view = KBM.ds[ds.ns]
            const now = kbDsRows(kbMOBJ(view.value).models)
            const base = kbDsRows(kbMOBJ(view.base).models)
            const rows = on ? now.concat(base.filter((r) => l.indexOf(r.id) >= 0 && now.every((x) => x.id !== r.id))) : now.filter((r) => l.indexOf(r.id) < 0)
            if (rows.length === 0) throw new Error(kbsSay('Garde au moins un modèle, ou éteins le fournisseur', 'Keep at least one model, or turn the provider off'))
            await kbDsSave(ds.ns, { rows, touched: true }); continue
          }
          if (kbProvOf(route) !== route) { for (const x of l) await kbCompanionRemove(kbProvOf(route), x); continue }
          await kbsPick(route, (pick) => { for (const x of l) { if (on) pick[x] = true; else delete pick[x] } })
        }
        await kbMSyncBackground()
        return true
      }
      const kbsGpu = async (change, enabled) => {
        await kbsOnGpuChain(async () => {
          const now = await gpuRequest('load')
          const selected = change(now.selected)
          const on = enabled === undefined ? now.enabled : enabled
          const pick = on && selected.length === 0 ? now.models.map((x) => x.id) : selected
          if (on && pick.length === 0) throw new Error(m('kb.gpu.empty'))
          KBS.gpu = await gpuRequest('save', { scope: now.scope, enabled: on, selected: pick })
          await kbMLoad()
        })
        kbmNotify()
        return true
      }
      const kbsSwitch = async (p, on) => {
        if (p === 'kybernos') { const r = await kbsJson('/kybernos-cloud/models/provider', { enabled: on }); if (r === null || r.ok !== true) throw new Error(m('kb.models.error')); await kbsRead(true); return true }
        if (p === 'kybernos-gpu') { await kbsGpu((s) => s, on); return true }
        const ds = kbsDs(p)
        if (ds !== null) { await kbBaseSet(p, on); return true }
        const x = kbsProviders().filter((y) => y.id === p)[0]
        const sub = x !== undefined && x.sub !== '' ? x.sub : null
        if (sub !== null && x.tasksOnly === true) return kbsTasks(p, on, false)
        // Off: every way in. On: what was turned off.
        if (sub !== null && sub !== chatRoute && (on !== true ? KBM.local.indexOf(sub) >= 0 : kbsParked(p) !== true)) await kbsSubOn(sub, on)
        for (const r of (sub === chatRoute ? [chatRoute, p] : [p])) {
          if (on !== true && KBM.routes.indexOf(r) >= 0) await kbMDisable(r)
          else if (on === true && kbsParked(r)) await kbMEnable(r)
        }
        await kbMLoad()
        return true
      }
      const kbsSubOn = async (sub, on) => {
        const st = await kbsSub(sub, 'status')
        const ids = (Array.isArray(st.models) ? st.models : []).map((x) => x.id)
        const kept = (Array.isArray(st.selected) ? st.selected : []).filter((x) => ids.length === 0 || ids.indexOf(x) >= 0)
        const selected = on && kept.length === 0 ? ids.slice(0, 100) : kept
        if (on && !(st.installed === true && st.connected === true && st.supported === true)) throw new Error(kbsSay('Il reste une étape à finir', 'One step is left to finish'))
        if (on && selected.length === 0) throw new Error(m('kb.sub.empty'))
        await kbsSub(sub, 'save', { enabled: on, selected })
        await kbsSub(sub, 'status')
        await kbMLoad()
        return true
      }
      const kbsTasks = async (p, expose, bg) => {
        const x = kbsProviders().filter((y) => y.id === p)[0]
        if (x === undefined || x.worker === '') return false
        const row = await workerRow(x.worker)
        if (row === null) throw new Error(m('kb.cli.tasks.ko'))
        if (row.ligne != null && row.ligne.nous !== true) throw new Error(kbsSay('Cette ligne a été écrite à la main dans ton profil : elle se change là-bas', 'This line was written by hand in your profile: change it there'))
        let r = { ok: true }
        if (x.tasksOnly === true) r = await workerPost('/kybernos/tools/apply', { family: x.worker, profile: row.profil, action: expose ? (row.desactivee ? 'enable' : 'install') : 'disable' })
        else {
          if (expose && row.connexion !== true) r = await workerPost('/kybernos-workers/activate', { worker: x.worker, profile: row.profil })
          if (r.ok === true) r = await workerPost('/kybernos-workers/policy', { worker: x.worker, expose, background: expose && bg === true, profile: row.profil })
        }
        const s = await kbsJson('/kybernos-workers/state')
        if (s !== null && s.ok === true && Array.isArray(s.workers)) KBS.workers = s.workers
        kbmNotify()
        if (r.ok !== true) throw new Error(m('kb.cli.tasks.ko'))
        return true
      }
      const kbsMo = (id) => KBM.models.filter((mo) => mo.route + '/' + mo.id === id)[0] || null
      // One shared snapshot per route, never a key value. A successful POST is not retried if the next GET fails.
      const kbsPools = new Map()
      const kbsPoolListeners = new Set()
      const kbsPoolNotify = () => { for (const fn of kbsPoolListeners) { try { fn() } catch (e) { /* closed view */ } } }
      const kbsPoolView = (route) => {
        const state = kbsPools.get(route)
        const words = {
          title: kbsSay('Clés (pool)', 'Keys (pool)'), hint: kbsSay('Une clé par session pour préserver le cache. La clé déjà configurée devient la clé 1.', 'One key per session to preserve the cache. The existing key becomes key 1.'),
          key: kbsSay('Nouvelle clé API', 'New API key'), name: kbsSay('Nom (optionnel)', 'Name (optional)'), add: kbsSay('Ajouter une clé', 'Add key'),
          loading: kbsSay('Lecture…', 'Loading…'), retry: kbsSay('Relire', 'Reload')
        }
        const rows = (state ? state.keys : []).map((e) => {
          const disabled = e.disabled === true
          const paused = Date.parse(e.cooldownUntil) > Date.now()
          return { id: e.id, label: e.label || e.ref, action: disabled ? 'enable' : 'disable',
            button: disabled ? kbsSay('Réactiver', 'Enable') : kbsSay('Désactiver', 'Disable'),
            state: disabled ? kbsSay('désactivée', 'disabled') : (paused ? kbsSay('en pause', 'paused') : 'active'), tone: disabled ? 'gray' : (paused ? 'orange' : 'green') }
        })
        return { words, rows, busy: !state || !!state.pending, stale: !!(state && state.stale), error: state && state.error }
      }
      const kbsPoolRequest = (route, body) => {
        const path = '/kybernos-models/pool'
        const state = kbsPools.get(route) || { keys: [] }
        if (state.pending) return body ? Promise.resolve(false) : state.pending
        if (body && (state.stale || KBM.writable === false)) return Promise.resolve(false)
        kbsPools.set(route, state)
        state.error = ''
        state.pending = (async () => {
          if (body) {
            const posted = await kbsJson(path, body)
            if (!posted || posted.ok !== true) { state.error = kbsSay('Impossible de modifier la clé.', 'Could not update the key.'); return false }
            state.saved = true
          }
          const data = await kbsJson(path)
          if (!data || !data.ok || !kbPvIsObj(data.pools)) {
            state.stale = true
            state.keys = []
            state.error = state.saved ? kbsSay('Modification enregistrée. Impossible de relire les clés. Utilise « Relire » avant toute autre modification.', 'Change saved. Could not reload keys. Select Reload before making another change.') : kbsSay('Impossible de lire les clés.', 'Could not load keys.')
            return !!body
          }
          state.saved = false
          state.stale = false
          state.keys = Array.isArray(data.pools[route]) ? data.pools[route] : []
          return true
        })().finally(() => { state.pending = null; kbsPoolNotify() })
        kbsPoolNotify()
        return state.pending
      }
      const kbsOps = {
        poolView: kbsPoolView,
        poolSubscribe: (fn) => { kbsPoolListeners.add(fn); return () => kbsPoolListeners.delete(fn) },
        poolList: (route) => kbsPoolRequest(route),
        poolAdd: (route, key, label = '') => key.trim() ? kbsPoolRequest(route, { route, op: 'add', key: key.trim(), label: label.trim() }) : Promise.resolve(false),
        poolToggle: (route, id, op) => op === 'enable' || op === 'disable' ? kbsPoolRequest(route, { route, id, op }) : Promise.resolve(false),
        list: kbsList,
        read: kbsRead,
        subscribe: (fn) => { KBM.listeners.add(fn); return () => { KBM.listeners.delete(fn) } },
        /** What the page of one provider shows beside the list: its subscription, its worker. */
        provider: async (p) => {
          const x = kbsProviders().filter((y) => y.id === p)[0]
          if (x === undefined) return null
          const row = x.worker ? await workerRow(x.worker) : null
          if (x.sub !== '' && x.sub !== chatRoute && x.tasksOnly !== true) await kbsSub(x.sub, 'status').catch(() => null)
          let chat = null
          if (x.sub === chatRoute) chat = await accountRequest('status').catch(() => null)
          if (p === 'kybernos-gpu' && x.st !== 'none') { try { await kbsGpuRefresh() } catch (e) { /* the summary stands */ } }
          void kbsSyncExtra(); void kbsScoresExtra()
          const st = kbPvIsObj(KBS.subs[x.sub]) ? KBS.subs[x.sub] : null
          const s = subscriptionFor(x.sub) || {}
          return { sub: x.sub === chatRoute ? (chat === null ? null : { installed: true, supported: true, connected: chat.connected === true, enabled: KBM.routes.indexOf(chatRoute) >= 0, quotas: [], account: true, available: chat.available !== false }) : st, login: s.login || '', keyHint: s.keyHint ? m(s.keyHint) : '', keyed: Boolean(s.key),
            worker: row === null ? null : { connected: row.connexion === true, installed: row.installe === true, locked: row.ligne != null && row.ligne.nous !== true, task: row.connexion === true && (x.tasksOnly === true || (row.ligne != null && row.ligne.expose === true)), bg: row.ligne != null && row.ligne.arrierePlan === true,
              cmd: kbPvIsObj(row.install) && row.install.possible === true ? row.install.cmd : '', doc: kbPvIsObj(row.install) ? row.install.doc || '' : '', job: row.job || null } }
        },
        catalogue: async () => { const c = await kbQuickCatalogue(); const has = new Set(KBM.routes.concat(KBM.parked.map((x) => x.slug))); return c.providers.filter((x) => x.usable).map((x) => ({ id: x.id, t: x.nom, logo: x.logoId || '', free: x.libre, has: has.has(x.id), top: c.popular.indexOf(x.id) >= 0 })) },
        probe: (p) => { const ds = kbsDs(p); if (ds !== null || KB_MANAGED_ROUTES.indexOf(p) >= 0) return kbsRead(true).then(() => ({ ck: 'ok', n: 0, error: '' })); return kbsProbe(p, '') },
        /** The models a provider has now against the ones already known. */
        refresh: async (p) => {
          const before = kbsModelsOf(p)
          const had = new Set(before.map((x) => x.id))
          const sub = kbsSubsOf(p)
          let r = { ck: 'ok', error: '' }
          if (KB_MANAGED_ROUTES.indexOf(p) >= 0 || kbsDs(p) !== null) await kbsRead(true)
          else {
            if (sub !== null && KBS.subs[sub.id] !== undefined && KBS.subs[sub.id].connected === true) await kbsSub(sub.id, 'status')
            if (p === 'openai' && kbsMain(chatRoute) !== null) r = await kbsProbe(chatRoute, '')
            if (kbsMain(p) !== null) r = await kbsProbe(p, '')
          }
          void kbsSyncExtra(); void kbsScoresExtra()
          return { ck: r.ck, error: r.error, fresh: kbsModelsOf(p).filter((x) => had.has(x.id) !== true).map((x) => x.t) }
        },
        /** Checks a key without spending anything (the list of the provider), then stores it. A refused key is not stored. */
        key: async (p, key) => {
          const typed = String(key || '').trim()
          if (typed === '') throw new Error(m('kb.fk.err.nokey'))
          const ds = kbsDs(p)
          if (ds !== null) { const r = await kbDsSave(ds.ns, { key: typed }); if (r.keyOk === false) throw new Error(m('kb.pv.saved.key.ko')); KBS.bad[p] = false; return { ck: 'unknown', n: 0 } }
          const s = kbsSubsOf(p)
          const free = KB_FREE_KEYS.filter((e) => e.id === p)[0]
          if (kbsParked(p)) await kbMEnable(p)
          if (kbsMain(p) === null) {
            if (free !== undefined && s === null) { const r = await kbFreeConnect(free, typed); KBS.bad[p] = false; return { ck: r.proof === 'fail' ? 'unknown' : 'ok', n: r.n } }
            const entry = catDe(p)
            const chk = await kbSheetCheck(kbMApi(), { provider: p, apiKey: typed, ...(entry !== null && entry.url ? { baseURL: entry.url } : {}) }, { keyed: true })
            if (chk.ck === 'refused') kbsRefuse(chk)
            const r = await kbQuickKey(p, typed)
            if (r.ok !== true) throw new Error(m('kb.models.error') + ' (' + r.reason + ')')
            if (chk.cands !== null) KBS.cands[p] = chk.cands
            KBS.bad[p] = false
            return { ck: chk.ck, n: KBM.models.filter((mo) => mo.route === p).length }
          }
          const chk = await kbSheetCheck(kbMApi(), kbFetchProbe(p, { ...pvEditDraft(p), key: typed }), { keyed: true })
          if (chk.ck === 'refused') kbsRefuse(chk)
          const out = await kbPvSaveSmart(p, { ...pvEditDraft(p), key: typed, models: undefined })
          if (out.keyOk === false) throw new Error(m('kb.pv.saved.key.ko'))
          if (chk.cands !== null) { KBS.cands[p] = chk.cands; KBS.readAt[p] = Date.now() }
          KBS.bad[p] = false
          return { ck: chk.ck, n: chk.cands === null ? 0 : chk.cands.length }
        },
        cliKey: async (p, key) => { const s = kbsSubsOf(p); if (s === null || !s.key) return false; if (await kbPvCredential(kbMApi(), s.key, String(key).trim()) !== true) throw new Error(m('kb.cli.key.fail')); await kbsSub(s.id, 'status'); return true },
        switch: kbsSwitch,
        subOn: (p, on) => { const s = kbsSubsOf(p); return s === null ? false : kbsSubOn(s.id, on) },
        subCheck: (p) => { const s = kbsSubsOf(p); return s === null ? null : kbsSub(s.id, 'status') },
        install: async (p) => {
          const x = kbsProviders().filter((y) => y.id === p)[0]
          const row = x === undefined || x.worker === '' ? null : await workerRow(x.worker)
          if (row === null || !kbPvIsObj(row.install) || row.install.possible !== true) throw new Error(m('kb.cli.install.ko', { app: x === undefined ? '' : x.app }))
          const r = await workerPost('/kybernos-workers/install', { worker: x.worker, command: row.install.cmd })
          if (r.ok !== true && r.error !== 'already-installed') throw new Error(m('kb.cli.install.ko', { app: x.app }))
          return true
        },
        tasks: kbsTasks,
        login: (action, id) => accountRequest(action, id),
        /** ChatGPT is signed in: its models come into the chat as the page above adds them. */
        loginDone: async () => {
          if (kbsParked(chatRoute)) { await kbMEnable(chatRoute); return true }
          if (kbsMain(chatRoute) !== null) { await kbMLoad(); return true }
          const out = await kbFetchEngine(kbMApi(), { provider: chatRoute })
          await kbPvCreate({ tab: 'catalog', newSubscription: true, prov: chatRoute, id: chatRoute, name: chatName, url: '', key: '', models: out.kind === 'found' ? out.models.map(kbFetchAdopt) : [] })
          return true
        },
        rename: (p, t) => kbPvSaveSmart(p, { ...pvEditDraft(p), name: t, models: undefined }),
        address: async (p, url) => { const ds = kbsDs(p); if (ds !== null) return kbDsSave(ds.ns, { url }); return kbPvSaveSmart(p, { ...pvEditDraft(p), url, models: undefined }) },
        proto: (p, proto) => kbPvSaveSmart(p, { ...pvEditDraft(p), proto, models: undefined }),
        remove: async (p) => {
          const x = kbsProviders().filter((y) => y.id === p)[0]
          if (x !== undefined && x.sub !== '' && x.sub !== chatRoute && x.tasksOnly !== true && KBS.subs[x.sub] !== undefined) await kbsSub(x.sub, 'delete')
          for (const r of (x !== undefined && x.sub === chatRoute ? [chatRoute, p] : [p])) {
            if (kbsParked(r)) await kbMEnable(r)
            if (KBM.routes.indexOf(r) >= 0) await kbPvDelete(r)
            delete KBS.cands[r]; delete KBS.bad[r]
          }
          await kbMLoad()
          return true
        },
        /** A provider with an address of the person's own. Its models are read there; without a list, `model` names the one to use. */
        create: async (o) => {
          const url = String(o.url || '').trim()
          const probe = { baseURL: url.replace(/\/+$/, ''), api: o.proto || 'openai-completions', ...(o.key ? { apiKey: o.key } : {}) }
          const chk = await kbSheetCheck(kbMApi(), probe, { keyed: Boolean(o.key) })
          if (chk.ck === 'refused') kbsRefuse(chk)
          const rows = (chk.cands || []).map(kbFetchAdopt).map((r) => { delete r.outside; return r })
          if (o.model && rows.every((r) => r.id !== o.model)) rows.unshift({ id: o.model, name: '' })
          if (rows.length === 0) return { need: 'model', error: chk.err ? m(chk.err.key, chk.err.vars) : '' }
          let id = String(o.name || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'provider'
          const has = KBM.routes.concat(KBM.parked.map((x) => x.slug), KB_CATALOGUE.map((x) => x.id))
          for (let i = 2, b = id; has.indexOf(id) >= 0; i += 1) id = b + '-' + i
          const r = await kbPvCreate({ tab: 'custom', id, name: o.name, url, proto: o.proto || 'openai-completions', key: o.key || '', models: rows })
          return { id: r.slug, n: rows.length }
        },
        show: kbsShow,
        /** Every model of a provider at once; `on` false keeps the first one, as a provider that shows nothing is a provider that is off. */
        all: async (p, on) => {
          const l = kbsModelsOf(p).filter((x) => x.lock !== true && x.mine !== true)
          if (on) return kbsShow(l.filter((x) => x.on !== true).map((x) => x.id), true)
          const shown = l.filter((x) => x.on === true)
          return shown.length < 2 ? true : kbsShow(shown.slice(1).map((x) => x.id), false)
        },
        defaults: async (p) => {
          const ds = kbsDs(p)
          if (ds !== null) return kbDsSave(ds.ns, { restoreModels: true })
          await kbPvSaveSmart(p, { ...pvEditDraft(p), restoreModels: true, models: [] })
          const out = await kbFetchEngine(kbMApi(), { provider: p })
          if (out.kind === 'found') { const l = Array.isArray(KBS.cands[p]) ? KBS.cands[p].filter((c) => out.models.every((x) => x.id !== c.id)).map((c) => ({ ...c, undescribed: true })) : []; KBS.cands[p] = out.models.concat(l) }
          kbmNotify()
          return true
        },
        /** A model the provider has and does not list: asked for one word first, then added. */
        addModel: async (p, id) => {
          const name = String(id).trim()
          if (kbsModelsOf(p).some((x) => x.m === name && x.on)) throw new Error(m('kb.sh.c.dup'))
          const st = await kbSheetProbe(p, name)
          if (st === 'fail') throw new Error(kbsSay('Aucune réponse de ce modèle : vérifie son nom', 'No answer from this model: check its name'))
          const known = (KBS.cands[p] || []).some((c) => c.id === name)
          if (known) await kbsPick(p, (pick) => { pick[name] = true })
          else { const d = pvEditDraft(p); const rows = d.hadModels === true ? d.models : KBM.models.filter((mo) => mo.route === p).map((mo) => ({ id: mo.id, name: '' })); if (d.hadModels === true) await kbPvSaveSmart(p, { ...d, models: rows.concat([{ id: name, name: '' }]), touched: true }); else { await kbCompanionAdd(kbMApi(), p, [{ id: name, name: '' }]); await kbMLoad() } }
          void kbMSyncBackground()
          return st
        },
        dropModel: (id) => { const i = id.indexOf('/'); return kbCompanionRemove(kbProvOf(id.slice(0, i)), id.slice(i + 1)) },
        /** One fact of a model corrected (`null`: back to the public one). */
        setModel: async (id, k, v) => {
          const mo = kbsMo(id)
          if (mo === null) throw new Error(kbsSay('Ce modèle ne se modifie pas ici', 'This model is not edited here'))
          const before = { ...mo.ov }
          const back = v === null || kbsText(v) === kbsText(mo.remote[k] !== undefined ? mo.remote[k] : mo.baseCtl[k])
          const next = { ...mo.ov }
          if (back) delete next[k]; else next[k] = v
          mo.ov = next
          if (k === 'name') mo.name = v === null || v === '' ? mo.id : v
          if (await kbMPersist(mo, k, back ? null : v) !== true) { mo.ov = before; if (k === 'name') mo.name = before.name || mo.id; const why = mo.error; mo.error = null; kbmNotify(); throw new Error(why || m('kb.models.error')) }
          kbmNotify()
          return true
        },
        scores: async (id) => {
          const mo = kbsMo(id) || KBS.extra[id] || null
          if (mo === null) return null
          if (mo.scores === undefined || mo.scores === null) await kbMScoresLoad(kbsMo(id) !== null ? mo : Object.assign(mo, {}), false)
          return kbPvIsObj(mo.scores) ? mo.scores : null
        },
        scoresRead: async () => { const r = await kbMScoresStart(); KBS.extraScore = {}; await kbsScoresExtra(); return r },
        callKeys: async (patch) => { const r = await kbsJson('/kybernos-call/keys', { patch }); if (r === null || r.ok === false) throw new Error(r !== null && typeof r.error === 'string' ? r.error : m('kb.models.error')); const c = await kbsJson('/kybernos-call/status'); if (c !== null) KBS.calls = c; kbmNotify(); return true },
        callTest: async (service) => { const r = await kbsJson('/kybernos-call/test', { service }); if (r === null || r.ok !== true) throw new Error(r !== null && typeof r.error === 'string' ? r.error : m('kb.models.error')); return true },
        cloud: (what) => {
          if (what === 'account') { if (window.dispatchEvent(new CustomEvent('kybernos-cloud:account', { cancelable: true, detail: { section: 'computers' } }))) window.dispatchEvent(new CustomEvent('kybernos-cloud:open')); return true }
          window.dispatchEvent(new CustomEvent('kybernos-cloud:open'))
          return true
        },
      }
      const kbsSeam = (op, args) => (Object.prototype.hasOwnProperty.call(kbsOps, op) ? kbsOps[op](...(Array.isArray(args) ? args : [])) : undefined)
      // KB-SCREEN-SEAM-END
      const ModelsMain = () => h('div', {
        className: 'kbm-page',
        'data-kb': 'kybernos-models-page',
      },
      h('div', { className: 'kbm-pagehead' },
        pageHead({ id: 'kybernos-models', title: m('kb.models.surface.entry'), as: 'h1', className: 'kbm-h1' }),
        h('div', { className: 'kbm-sub' }, m('kb.models.surface.hint'))),
      h(KbBoundary, null, h(Panel, null)))
      // (02/10) No more « Local models » mount point here: this panel
      // only lives in the dedicated « Ollama local models » section.

      return {
        // `remote` carries the two namespaces used: settings (read and
        // write of llm-pi-ai) and llm (model discovery). The names are
        // those of the native Models page, to write at exactly the same place.
        inject: ['slots', 'remote', 'remote.settings', 'remote.llm', 'remote.credentials', 'locale'],
        apply(ctx) {
          kbCtx = ctx
          const slots = ctx.get('slots')
          if (slots === undefined || slots === null) {
            console.error('[kybernos-models] slots service unavailable: no interface')
            return
          }
          ctx.effect(() => { kbPoseControles(); return styles.insert(CSS) }, 'kybernos-models: styles')
          // The first-run wizard (kybernos-plugin) saves a pasted key through this; it checks the function is there.
          ctx.effect(() => {
            const seam = { saveKey: kbQuickKey, saveCredential: kbQuickCredential, providers: KB_QK_PROVIDERS.slice(), catalogue: kbQuickCatalogue }
            try { window.__KB_MODELS__ = seam } catch (e) { /* no window */ }
            return () => { try { if (window.__KB_MODELS__ === seam) delete window.__KB_MODELS__ } catch (e) { /* no window */ } }
          }, 'kybernos-models: wizard seam')
          // The module « AI Providers & Models » of kybernos-db works through this one (KB-SCREEN-SEAM above).
          ctx.effect(() => {
            try { window.__KB_MODEL_SCREEN__ = kbsSeam } catch (e) { /* no window */ }
            return () => { try { if (window.__KB_MODEL_SCREEN__ === kbsSeam) delete window.__KB_MODEL_SCREEN__ } catch (e) { /* no window */ } }
          }, 'kybernos-models: screen seam')
          // Three seats on the native Models page: the Kybernos Cloud card
          // BEFORE the provider list (seat settings.models.header that
          // the harness declares in its Models section), the detailed catalogue
          // in the panel's body, and the order marker in the
          // provider-card seat (one per native row).
          slots.inject('settings.models.header', () => slots.register(
            { name: 'settings.models.header', id: 'kybernos-models', order: -100 },
            Panel))
          // ── the « Kybernos Cloud » row at the head of the native list ──────
          // The provider-card seat is rendered IN every row of the list
          // (key = settings namespace). This component only paints an
          // invisible marker in the really configured kybernos row; the
          // plugin's CSS then lifts that row (`order:-1` on the
          // list, already a flex column). The row stays 100 % native —
          // Edit, Delete, key and model editor — only its DISPLAY position
          // changes: « just before DeepSeek », as requested.
          // Zero DSH core patch.
          slots.inject('settings.models.provider-card', () => slots.register(
            { name: 'settings.models.provider-card', key: 'llm-pi-ai', id: 'kybernos-rowmark', priority: 0 },
            RowMark))
          // ── our own surface: a Settings section ───────────────
          // `settings.section` is declared by `@deepseek-ai/dsh-client-ui-settings`;
          // we inject into it (replayed if the declaration comes back) and register
          // our menu under our own identifier, AFTER the native Models
          // (`order: 10`) so as not to move theirs.
          ctx.effect(() => slots.inject('settings.section', () => slots.register(
            { name: 'settings.section', id: SURFACE_ID, order: 20,
              label: () => m('kb.models.surface.entry') },
            ModelsMain)), 'kybernos-models: section de Reglages')
          // DSH's own Models page: footer note, and the menu cell hidden while this plugin is healthy.
          try {
            slots.inject('settings.models.footer', () => slots.register({ name: 'settings.models.footer', id: 'kybernos-native-note', order: 100 }, NativeNote))
          } catch (e) { /* the seat is optional */ }
          ctx.effect(() => {
            kbNatOwner = true
            kbNatApply()
            const tick = setInterval(kbNatApply, 1200)
            return () => { clearInterval(tick); kbNatOwner = false; kbNatApply() }
          }, 'kybernos-models: native page menu cell')
          if (KBM.live === true) { try { kbMLoad() } catch (e) { /* chargement best-effort */ } }
          // The same invalidations as the native Models page: a provider,
          // a key or a model added ELSEWHERE (native page, another screen, another
          // session) makes the document read again — without reloading the page. An edit
          // of cordis.patch.yml made OUTSIDE the GUI emits nothing (no watcher
          // in the installed harness, measured on 23/09/2026): that one only shows
          // after a DSH restart.
          ctx.effect(() => {
            const remote = ctx.remote
            const fermer = []
            if (remote !== null && remote !== undefined && typeof remote.$on === 'function') {
              for (const ev of ['settings/document-updated', 'credentials/reference-updated', 'llm/adapters-updated']) {
                try { fermer.push(remote.$on(ev, kbMRefresh)) } catch (e) { /* signal absent: the others remain */ }
              }
            }
            if (typeof ctx.on === 'function') {
              try { fermer.push(ctx.on('connection/reset', kbMRefresh)) } catch (e) { /* same */ }
            }
            return () => {
              if (kbMRefreshTimer !== null) { clearTimeout(kbMRefreshTimer); kbMRefreshTimer = null }
              for (const f of fermer) { try { if (typeof f === 'function') f() } catch (e) { /* already closed */ } }
            }
          }, 'kybernos-models: catalogue invalidations')
        },
      }
    } catch (kbBootError) {
      try { console.error('[kybernos-models] chargement impossible — plugin desactive, GUI preservee', kbBootError) } catch (e2) { /* console indisponible */ }
      return { apply() { /* plugin desactive apres erreur de chargement */ } }
    }
  },
})
