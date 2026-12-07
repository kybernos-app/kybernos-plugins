// ═══════════════════════════════════════════════════════════════════════════
// @local/kybernos-free-llms — client: the "Free LLMs" panel, one door only: a
// dedicated Settings section.
//
// The panel:
//   1. LISTS OpenCode Zen's free models, read live from the host (`/free-llms/status`).
//   2. CONNECTS them into DSH via the host (`/free-llms/enable`), which writes the
//      `opencode-free` route into the `llm-pi-ai` namespace — the same channel the
//      native Models page uses.
//   3. PROBES one model through the full free-tier contract (`/free-llms/health`), so
//      if OpenCode hardens the tier the panel says so instead of silently failing.
//
// Honesty: nothing is simulated. A model that upstream refuses reports its real code.
// The prompt-retention notice (free tier may keep prompts for training) is shown and
// must be acknowledged before Connect — never wired silently.
// ═══════════════════════════════════════════════════════════════════════════
window.__ModuleLoader__.load({
  id: '@local/kybernos-free-llms',
  factory(require) {
    try {
      const React = require('react')
      const h = React.createElement

      const KB_NS = 'llm-pi-ai'
      const ROUTE_ID = 'opencode-free'

      // ── i18n minimal (fr first, en fallback) ─────────────────────────────
      const KB_M_T = {
        'kfl.titre': { fr: 'Free LLMs', en: 'Free LLMs' },
        'kfl.soustitre': { fr: 'Des modèles gratuits, sans compte ni clé API.', en: 'Free models, no account or API key.' },
        'kfl.avertis': { fr: 'Ces modèles sont gratuits : les prompts envoyés peuvent être conservés par OpenCode pour améliorer leurs modèles. N’y envoie rien de sensible.', en: 'These models are free: prompts you send may be retained by OpenCode to improve their models. Do not send anything sensitive.' },
        'kfl.liste': { fr: 'Modèles gratuits disponibles', en: 'Available free models' },
        'kfl.vide': { fr: 'Aucun modèle gratuit détecté pour l’instant.', en: 'No free model detected right now.' },
        'kfl.catalogue.err': { fr: 'Catalogue injoignable : {err}', en: 'Catalog unreachable: {err}' },
        'kfl.connecter': { fr: 'Brancher sur Kybernos', en: 'Connect to Kybernos' },
        'kfl.connecte': { fr: 'Branché', en: 'Connected' },
        'kfl.deconnecter': { fr: 'Retirer', en: 'Remove' },
        'kfl.encours': { fr: 'Connexion…', en: 'Connecting…' },
        'kfl.accuse': { fr: 'J’ai compris que mes prompts peuvent être conservés.', en: 'I understand my prompts may be retained.' },
        'kfl.recheck': { fr: 'Revérifier', en: 'Re-check' },
        'kfl.recheck.encours': { fr: 'Vérification…', en: 'Checking…' },
        'kfl.recheck.titre': { fr: 'Interroge de nouveau le palier gratuit et relit la liste, sans utiliser la mémoire de quelques minutes.', en: 'Asks the free tier again and reads the list again, skipping the few minutes the page remembers.' },
        'kfl.verifie': { fr: 'Dernière vérification {time}', en: 'Last checked {time}' },
        'kfl.sonde.ok': { fr: 'Répond — contrat accepté.', en: 'Answers — contract accepted.' },
        'kfl.sonde.ko': { fr: 'Le test a échoué ({code}).', en: 'The test failed ({code}).' },
        'kfl.tier.locked': { fr: 'Le palier gratuit est indisponible pour le moment : OpenCode l’a verrouillé, ces modèles ne peuvent pas répondre. Réessaie plus tard.', en: 'The free tier is unavailable right now: OpenCode has locked it, so these models cannot answer. Try again later.' },
        'kfl.tier.rate': { fr: 'Le palier gratuit est saturé pour le moment. Réessaie dans un instant.', en: 'The free tier is busy right now. Try again in a moment.' },
        'kfl.tier.network': { fr: 'OpenCode est injoignable. Vérifie la connexion.', en: 'OpenCode cannot be reached. Check the connection.' },
        'kfl.tier.model': { fr: 'Le modèle testé n’est plus proposé par le palier gratuit.', en: 'The tested model is no longer offered by the free tier.' },
        'kfl.relance': { fr: 'Si un modèle n’apparaît pas dans le sélecteur : relance Kybernos.', en: 'If a model does not show in the picker: restart Kybernos.' },
        'kfl.auto': { fr: 'Activé automatiquement au premier lancement.', en: 'Enabled automatically at first run.' },
        'kfl.erreur': { fr: 'Erreur', en: 'Error' },
        'kfl.nonsauve': { fr: 'Ton choix n’a pas pu être enregistré sur ce disque. Réessaie, ou vérifie qu’il reste de la place.', en: 'Your choice could not be saved on this disk. Try again, or check that there is room left.' },
        // The page's host half does not answer (DSH not restarted after an update, a failing route): the same sentence as the other settings pages.
        'kfl.hote': { fr: 'L’assistant de cette page ne répond pas. Si l’appli vient d’être mise à jour, redémarre-la, puis appuie sur Réessayer.', en: 'This page’s helper is not answering. If the app was just updated, restart it, then press Retry.' },
        'kfl.reessayer': { fr: 'Réessayer', en: 'Retry' },
        'kfl.page.titre': { fr: 'Free LLMs', en: 'Free LLMs' },
        // The free models of the Kybernos Cloud catalogue (Vercel AI Gateway's no-charge models, owner decision 2026-12-07).
        'kfl.cloud.titre': { fr: 'Modèles gratuits de Kybernos Cloud', en: 'Kybernos Cloud free models' },
        'kfl.cloud.avertis': { fr: 'Ces modèles ne coûtent rien, mais leurs fournisseurs peuvent garder ce que tu leur envoies, et s’en servir pour s’entraîner. N’y envoie rien de sensible.', en: 'These models cost nothing, but their providers may keep what you send them and train on it. Do not send anything sensitive.' },
        'kfl.cloud.signin': { fr: 'Connecte-toi à Kybernos Cloud pour les utiliser.', en: 'Sign in to Kybernos Cloud to use them.' },
        'kfl.cloud.signin.btn': { fr: 'Se connecter', en: 'Sign in' },
        'kfl.cloud.vide': { fr: 'Ton serveur Kybernos ne propose aucun modèle gratuit pour l’instant.', en: 'Your Kybernos server offers no free model right now.' },
        'kfl.cloud.utiliser': { fr: 'Utiliser', en: 'Use' },
        'kfl.cloud.actuel': { fr: 'Modèle par défaut', en: 'Default model' },
        'kfl.cloud.echec': { fr: 'Ce modèle n’a pas pu devenir le modèle par défaut. Réessaie dans un instant.', en: 'This model could not become the default. Try again in a moment.' },
        'kfl.cloud.gratuit': { fr: 'Gratuit', en: 'Free' },
        'kfl.cloud.accord': { fr: 'Ce que le serveur te demande d’accepter', en: 'What the server asks you to accept' },
        'kfl.cloud.accord.echec': { fr: 'Ton accord n’a pas pu être enregistré par le serveur ({code}). Réessaie, ou accepte ce fournisseur depuis la console de ton espace.', en: 'The server could not record your agreement ({code}). Try again, or accept this provider from your workspace console.' },
        'kfl.opencode.titre': { fr: 'OpenCode Zen', en: 'OpenCode Zen' },
      }
      // « fr » for the French of the product (the locale id « kybernos », or any fr*), « en » for every other language, translated
      // or not: it is what Kybernos resolved (the <html lang> stays « en » under the Language page's French, « kybernos » under DSH's selector).
      const kbLocaleRead = () => {
        try {
          const l = String(window.__KB_LANG_RESOLVE__())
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

      // ── icons (Lucide traces, same as the other plugins) ─────────────────
      const ICONS = {
        check: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M8 12l3 3 5-6'],
        link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71 1.71'],
        refresh: ['M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 'M21 3v5h-5', 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16', 'M8 16H3v5'],
        trash: ['M3 6h18', 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2', 'M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14', 'M10 11v6', 'M14 11v6'],
      }
      const Ic = (name, size) => {
        const d = ICONS[name]
        if (d === undefined) return null
        const w = size === undefined ? 16 : size
        return h('svg', { width: w, height: w, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false', style: { flex: 'none' } },
          d.map((p, i) => h('path', { d: p, key: i })))
      }

      // ── styles: shared kbm-* contract + this panel's kfl-* layout ───────
      const styles = (() => {
        const tags = new Set()
        return {
          insert(css, mark) {
            const tag = document.createElement('style')
            tag.dataset.plugin = mark
            tag.textContent = css
            document.head.append(tag)
            tags.add(tag)
            return () => { tags.delete(tag); tag.remove() }
          },
        }
      })()

      const KBM_CSS = "/* kbm-* : the shared Kybernos plugin contract (extract from dsh.css) */\n" +
        ".kbm-btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: none; border-radius: 18px; cursor: pointer; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); background: transparent; padding: 0 14px; }\n" +
        ".kbm-btn:disabled { cursor: not-allowed; opacity: 0.4; }\n" +
        ".kbm-btn-md { height: 36px; }\n" +
        ".kbm-btn-sm { height: 28px; font-size: 12px; line-height: 18px; padding: 0 10px; border-radius: 14px; }\n" +
        ".kbm-btn-primary { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-foreground); }\n" +
        ".kbm-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover); }\n" +
        ".kbm-btn-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }\n" +
        ".kbm-btn-outline { border: 0.5px solid var(--dsw-alias-border-l3); background: transparent; }\n" +
        ".kbm-btn-outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }\n" +
        ".kbm-tag { display: inline-flex; align-items: center; border-radius: 999px; padding: 1px 8px; font-size: 11px; line-height: 17px; font-weight: 500; white-space: nowrap; }\n" +
        ".kbm-tag[data-tone='neutral'] { background: var(--dsw-alias-bg-module-platform); color: var(--dsw-alias-label-secondary); }\n" +
        ".kbm-tag[data-tone='success'] { background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); color: var(--dsw-alias-state-success-primary); }\n" +
        ".kbm-tag[data-tone='warning'] { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, transparent); color: var(--dsw-alias-state-warn-primary); }\n" +
        "/* The tag inks are the state fills (2.1:1 on their pale tint in the light schemes): there they are pulled toward the text colour (audit A1-11). */\n" +
        "body:not([data-ds-dark-theme]) .kbm-tag[data-tone='success'] { color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 50%, var(--dsw-alias-label-primary)); }\n" +
        "body:not([data-ds-dark-theme]) .kbm-tag[data-tone='warning'] { color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 50%, var(--dsw-alias-label-primary)); }\n" +
        ".kbm-dot { position: relative; display: inline-block; flex: none; width: 10px; height: 10px; }\n" +
        ".kbm-dot::after { content: ''; position: absolute; inset: 20%; border-radius: 50%; background: currentColor; }\n" +
        ".kbm-dot[data-state='done'] { color: var(--dsw-alias-state-success-primary); }\n" +
        ".kbm-dot[data-state='warning'] { color: var(--dsw-alias-state-warn-primary); }\n" +
        ".kbm-dot[data-state='error'] { color: var(--dsw-alias-state-error-primary); }\n" +
        ".kbm-dot[data-state='idle'] { color: var(--dsw-alias-state-idle-primary); }\n"

      const KFL_CSS = "/* kfl-* : the Free LLMs panel layout (this bundle only — DSH tokens) */\n" +
        ".kfl-root { max-width: 720px; margin-bottom: 16px; }\n" +
        "/* Light schemes: label-tertiary is 3.7:1 on white. Inside this page it reads as label-secondary, 5.8:1 (audit A1-05); the dark scheme keeps its hierarchy. */\n" +
        "body:not([data-ds-dark-theme]) .kfl-root{--dsw-alias-label-tertiary:var(--dsw-alias-label-secondary)}\n" +
        ".kfl-head { margin: 0 0 14px; }\n" +
        // The description sits in the « ? » card; this line is the fallback where there is no Suite: 6px under the title.
        ".kfl-soustitre { margin: 6px 0 0; color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.5; }\n" +
        ".kfl-avertis { margin: 0 0 14px; padding: 10px 12px; border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); color: var(--dsw-alias-state-warn-label, var(--dsw-alias-state-warn-primary)); font-size: 13px; line-height: 1.5; }\n" +
        "body:not([data-ds-dark-theme]) .kfl-avertis { color: color-mix(in srgb,var(--dsw-alias-state-warn-primary) 50%,var(--dsw-alias-label-primary)); }\n" +
        "body[data-ds-dark-theme] .kfl-avertis { color: var(--dsw-alias-state-warn-primary); }\n" +
        ".kfl-tete { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 10px; margin: 0 0 8px; }\n" +
        ".kfl-tete .kfl-section { margin: 0; flex: 1; min-width: 0; }\n" +
        ".kfl-verifie { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); white-space: nowrap; }\n" +
        "@media (pointer: coarse) { .kfl-tete .kbm-btn-sm { height: 40px; } }\n" +
        "@media (max-width: 520px) { .kfl-tete .kfl-section { flex-basis: 100%; } .kfl-verifie { flex: 1; } }\n" +
        ".kfl-cloud { margin: 0 0 20px; }\n" +
        ".kfl-opencode { margin-top: 4px; }\n" +
        ".kfl-accord { margin: 0 0 12px; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: 10px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); max-height: 180px; overflow: auto; }\n" +
        ".kfl-accord p { margin: 4px 0 0; white-space: pre-wrap; }\n" +
        ".kfl-section { margin: 0 0 8px; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-tertiary); }\n" +
        ".kfl-liste { display: flex; flex-direction: column; gap: 6px; margin: 0 0 12px; }\n" +
        ".kfl-mod { display: flex; align-items: center; gap: 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); padding: 10px 12px; }\n" +
        ".kfl-mod-nom { flex: 1; min-width: 0; font-family: var(--ds-font-family-code, monospace); font-size: 13px; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n" +
        ".kfl-accuse { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 12px; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-secondary); cursor: pointer; }\n" +
        ".kfl-accuse input { flex: none; width: 16px; height: 16px; margin: 2px 0 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }\n" +
        ".kfl-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 0 0 10px; }\n" +
        ".kfl-note { margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }\n" +
        ".kfl-erreur { margin: 8px 0 0; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }\n" +
        ".kfl-bandeau { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0 0 12px; padding: 10px 12px; border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }\n" +
        ".kfl-bandeau > span { flex: 1; min-width: 220px; }\n" +
        ".kfl-sonde { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; font-size: 13px; color: var(--dsw-alias-label-secondary); }\n" +
        ".kfl-sonde[data-ok='true'] { color: var(--dsw-alias-state-success-primary); }\n" +
        ".kfl-sonde[data-ok='false'] { color: var(--dsw-alias-state-error-primary); }\n" +
        ".kfl-locked { margin: 0 0 10px; font-size: 13px; line-height: 1.5; color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 80%, var(--dsw-alias-label-primary)); }\n"

      // ── host calls ───────────────────────────────────────────────────────
      // A refused connection, a 404 page or any answer that is not JSON is the same thing for the person: the host half does not
      // answer ('hote'), told by one sentence, never the browser's « Failed to fetch ».
      const jsonGet = async (path) => {
        try {
          const r = await fetch(path, { headers: { accept: 'application/json' }, cache: 'no-store' })
          return await r.json()
        } catch (e) { return { ok: false, error: 'hote' } }
      }
      const jsonPost = async (path, body) => {
        try {
          const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body === undefined ? {} : body) })
          return await r.json()
        } catch (e) { return { ok: false, error: 'hote' } }
      }
      // What a failed call says: the sentence for a host that does not answer, « Error: <reason> » otherwise.
      const erreurDe = (r, repli) => (r && r.error === 'hote' ? m('kfl.hote') : (r && r.error === 'state-not-saved' ? m('kfl.nonsauve') : m('kfl.erreur') + sep() + String((r && r.error) || repli)))

      const skelHelper = () => {
        try {
          const k = window.__KB_SKEL__
          return (k !== null && k !== undefined && typeof k.bone === 'function' && typeof k.wrap === 'function') ? k : null
        } catch (e) { return null }
      }

      // True where the Suite's « ? » card (window.__KB_HELP__.Help) does not exist: only then is the page's description drawn under its title (it lives in the card otherwise). Read at render time, never at load.
      const helpAbsent = () => { try { return !(typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help) } catch (e) { return true } }
      /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }

      // What a failed probe means, in a sentence: the codes of the gateway are for the host, not for a person.
      const KFL_REASONS = { free_tier_locked: 'kfl.tier.locked', rate_limited: 'kfl.tier.rate', network: 'kfl.tier.network', model_unknown: 'kfl.tier.model', model_protocol_unsupported: 'kfl.tier.model', no_model: 'kfl.vide' }
      const reasonOf = (code) => (KFL_REASONS[code] !== undefined ? m(KFL_REASONS[code]) : m('kfl.sonde.ko', { code: String(code || 'error') }))

      // ── Kybernos Cloud free models ───────────────────────────────────────
      /** The chat models the signed-in Kybernos Cloud catalogue prices at $0, read from `GET /kybernos-cloud/models` (`models.prices`:
       *  `{ id: [read, written] }`, dollars per million tokens). A price that does not read is never taken for free. Pure. */
      const cloudFreeOf = (body) => {
        if (body === null || typeof body !== 'object' || body.ok !== true) return { connected: null, provider: null, ids: [] }
        if (body.connected !== true) return { connected: false, provider: null, ids: [] }
        const models = body.models !== null && typeof body.models === 'object' ? body.models : {}
        const prices = models.prices !== null && typeof models.prices === 'object' && !Array.isArray(models.prices) ? models.prices : {}
        const known = Array.isArray(models.ids) ? models.ids : null
        const zero = (v) => typeof v === 'string' && /^0+(\.0+)?$/.test(v)
        // A model made only to call tools (Vercel's « toolcall ») cannot hold a conversation: agents may use it, the chat offer does not.
        const chatty = (id) => !/(^|[-_./])tool-?call([-_.]|$)/i.test(id)
        const ids = Object.keys(prices).filter((id) => chatty(id) && Array.isArray(prices[id]) && zero(prices[id][0]) && zero(prices[id][1]) && (known === null || known.indexOf(id) >= 0)).sort()
        return { connected: true, provider: typeof models.provider === 'string' && models.provider !== '' ? models.provider : 'kybernos', ids }
      }

      const CloudFree = () => {
        const [cloud, setCloud] = React.useState(null)
        const [ack, setAck] = React.useState(false)
        const [busy, setBusy] = React.useState(null)
        const [current, setCurrent] = React.useState(null)
        const [fail, setFail] = React.useState(null)
        // The providers the workspace must accept first (server ADR 0048): their statement is shown, and agreeing sends its digest back.
        const [acc, setAcc] = React.useState([])
        const readAcc = React.useCallback(async () => {
          const r = await jsonGet('/kybernos-cloud/llm/acceptances')
          setAcc(r && r.ok === true && Array.isArray(r.providers) ? r.providers : [])
        }, [])
        React.useEffect(() => {
          let dead = false
          jsonGet('/kybernos-cloud/models').then((r) => { if (dead !== true) setCloud(cloudFreeOf(r)) })
          readAcc()
          return () => { dead = true }
        }, [readAcc])
        // Not read yet, or no Kybernos Cloud on this install (the route does not answer): the section stays away.
        if (cloud === null || cloud.connected === null) return null
        const needed = (id) => acc.filter((p) => p.status !== 'accepted' && Array.isArray(p.models) && p.models.indexOf(id) >= 0 && typeof p.digest === 'string')
        const use = async (id) => {
          setFail(null); setBusy(id)
          for (const p of needed(id)) {
            const a = await jsonPost('/kybernos-cloud/llm/accept', { provider_id: p.provider_id, digest: p.digest })
            if (!(a && a.ok === true)) { setBusy(null); setFail(m('kfl.cloud.accord.echec', { code: String((a && a.error) || 'error') })); await readAcc(); return }
          }
          if (needed(id).length > 0) await readAcc()
          const r = await jsonPost('/kybernos/model/auto', { provider: cloud.provider, model: id, chosen: true })
          setBusy(null)
          if (r && r.ok === true && r.switched === true) setCurrent(id); else setFail(m('kfl.cloud.echec'))
        }
        // The server's own sentences for the providers of the free models that still wait for an agreement, each once.
        const statements = (cloud.ids || []).reduce((out, id) => {
          for (const p of needed(id)) if (p.statement !== '' && out.indexOf(p.statement) < 0) out.push(p.statement)
          return out
        }, [])
        const signIn = () => { try { window.dispatchEvent(new CustomEvent('kybernos-cloud:open')) } catch (e) { /* the account sheet is not mounted */ } }
        return h('div', { className: 'kfl-cloud', 'data-kfl': 'cloud' },
          h('div', { className: 'kfl-section' }, m('kfl.cloud.titre')),
          h('p', { className: 'kfl-avertis' }, m('kfl.cloud.avertis')),
          cloud.connected === false
            ? h('div', { className: 'kfl-bandeau', 'data-kfl': 'cloud-signin' },
              h('span', null, m('kfl.cloud.signin')),
              h('button', { className: 'kbm-btn kbm-btn-sm kbm-btn-primary', onClick: signIn }, m('kfl.cloud.signin.btn')))
            : cloud.ids.length === 0
            ? h('p', { className: 'kfl-note', 'data-kfl': 'cloud-vide' }, m('kfl.cloud.vide'))
            : h('div', null,
              statements.length > 0
                ? h('div', { className: 'kfl-accord', 'data-kfl': 'cloud-statement' },
                  h('div', { className: 'kfl-section' }, m('kfl.cloud.accord')),
                  statements.map((t, i) => h('p', { key: 'st' + i }, t)))
                : null,
              h('label', { className: 'kfl-accuse' },
                h('input', { type: 'checkbox', checked: ack, 'data-kfl': 'cloud-ack', onChange: (e) => setAck(e.target.checked) }),
                h('span', null, m('kfl.accuse'))),
              h('div', { className: 'kfl-liste' }, cloud.ids.map((id) => h('div', { className: 'kfl-mod', key: id, 'data-kfl': 'cloud-mod' },
                h('span', { className: 'kbm-dot', 'data-state': 'done' }),
                h('span', { className: 'kfl-mod-nom', title: id }, id),
                current === id
                  ? h('span', { className: 'kbm-tag', 'data-tone': 'success' }, m('kfl.cloud.actuel'))
                  : h('button', { className: 'kbm-btn kbm-btn-sm kbm-btn-outline', disabled: ack !== true || busy !== null, 'data-kfl': 'cloud-use', onClick: () => use(id) },
                    busy === id ? m('kfl.encours') : m('kfl.cloud.utiliser'))))),
              fail !== null ? h('p', { className: 'kfl-erreur', role: 'alert' }, fail) : null))
      }

      // ── the panel ────────────────────────────────────────────────────────
      const Panel = () => {
        const [status, setStatus] = React.useState(null)
        const [busy, setBusy] = React.useState(null) // 'connect' | 'probe' | null
        const [ack, setAck] = React.useState(false)
        const [erreur, setErreur] = React.useState(null)
        const [probe, setProbe] = React.useState(null)
        // Does the free tier answer right now? null until known. Asked on open (the host remembers the verdict for a few minutes),
        // so the page never offers to connect models that cannot answer.
        const [tier, setTier] = React.useState(null)
        // `checkedAt` is the host's own stamp of the probe (ISO): the page never makes up the time of a check it did not get.
        const verdictOf = (r) => {
          const checkedAt = r !== null && r !== undefined && typeof r.checkedAt === 'string' ? r.checkedAt : null
          return r !== null && r !== undefined && r.ok === true ? { ok: true, checkedAt } : { ok: false, code: (r && r.code) || 'error', checkedAt }
        }
        const timeOf = (iso) => {
          try { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) } catch (e) { return null }
        }

        const refresh = React.useCallback(async () => {
          const s = await jsonGet('/free-llms/status')
          if (s && s.ok === true) {
            setStatus(s)
            setAck((s.state && s.state.acknowledged === true) || false)
            setErreur(null)
          } else {
            setErreur(erreurDe(s, 'status'))
          }
        }, [])

        React.useEffect(() => { refresh() }, [refresh])
        React.useEffect(() => {
          let dead = false
          jsonGet('/free-llms/health?cached=1').then((r) => { if (dead !== true && r !== null && typeof r === 'object') setTier(verdictOf(r)) })
          return () => { dead = true }
        }, [])

        const connecter = async () => {
          setErreur(null); setBusy('connect')
          const r = await jsonPost('/free-llms/enable', { acknowledged: ack === true })
          setBusy(null)
          if (r && r.ok === true) { await refresh() } else {
            setErreur(erreurDe(r, 'refused'))
          }
        }
        const deconnecter = async () => {
          setErreur(null); setBusy('connect')
          const r = await jsonPost('/free-llms/disable', {})
          setBusy(null)
          await refresh()
          // The host says when it could not keep the choice (state-not-saved): the person is told, not left looking at a page that changed back.
          if (r && r.ok !== true && r.error === 'state-not-saved') setErreur(erreurDe(r, 'refused'))
        }
        const sonder = async () => {
          setErreur(null); setProbe(null); setBusy('probe')
          const r = await jsonGet('/free-llms/health')
          setBusy(null)
          setProbe(r && r.ok === true ? { ok: true, model: r.model } : { ok: false, code: (r && r.code) || 'error' })
          setTier(verdictOf(r))
          await refresh()
        }

        const wired = status !== null && status.state && status.state.wired === true
        const models = status !== null && Array.isArray(status.models) ? status.models : []
        const catalogOk = status !== null && status.catalogOk === true
        const locked = tier !== null && tier.ok === false && tier.code === 'free_tier_locked'
        const checkedTime = tier !== null && typeof tier.checkedAt === 'string' ? timeOf(tier.checkedAt) : null

        return h('div', { className: 'kfl-root', 'data-kfl': 'panneau' },
          h('div', { className: 'kfl-head' },
            pageHead({ id: 'kybernos-free-llms', lead: m('kfl.soustitre'), title: m('kfl.titre'), className: 'kfl-titre' }),
            // The description lives in the « ? » card (`lead`); it stays under the title only where the Suite's Help does not exist.
            helpAbsent() ? h('p', { className: 'kfl-soustitre' }, m('kfl.soustitre')) : null),
          // The free models of the Kybernos Cloud catalogue first: they are the ones that answer (the OpenCode tier is locked to OpenCode itself).
          h(CloudFree, null),
          h('div', { className: 'kfl-section kfl-opencode' }, m('kfl.opencode.titre')),
          // A warning about what is kept, not a description of the page: it stays on the page.
          h('p', { className: 'kfl-avertis' }, m('kfl.avertis')),

          h('div', { className: 'kfl-tete' },
            h('div', { className: 'kfl-section' }, m('kfl.liste')),
            checkedTime !== null ? h('span', { className: 'kfl-verifie', 'data-kfl': 'verifie' }, m('kfl.verifie', { time: checkedTime })) : null,
            h('button', { className: 'kbm-btn kbm-btn-sm kbm-btn-outline', disabled: busy !== null, title: m('kfl.recheck.titre'), 'data-kfl': 'recheck', onClick: sonder },
              Ic('refresh', 12), busy === 'probe' ? m('kfl.recheck.encours') : m('kfl.recheck'))),
          // A locked tier already has its sentence just below (the line with `data-kfl="tier-locked"`): the check does not say it twice.
          (probe !== null && !(locked && probe.ok !== true && probe.code === 'free_tier_locked'))
            ? h('div', { className: 'kfl-sonde', 'data-ok': probe.ok === true ? 'true' : 'false' },
              h('span', { className: 'kbm-dot', 'data-state': probe.ok === true ? 'done' : 'error' }),
              probe.ok === true ? m('kfl.sonde.ok') : reasonOf(probe.code))
            : null,
          locked ? h('p', { className: 'kfl-locked', role: 'status', 'data-kfl': 'tier-locked' }, m('kfl.tier.locked')) : null,
          // Not read yet: bones in the rows' own box (the shared skeleton helper of the core plugin, window.__KB_SKEL__), instead of
          // the « no free model » line that then got replaced. Without the helper the line shows, as before.
          // The first read failed: the reason and a Retry take the list's place (it used to say « No free model detected » above a bare error).
          (status === null && erreur !== null)
            ? h('div', { className: 'kfl-bandeau', role: 'alert', 'data-kfl': 'injoignable' },
              h('span', null, erreur),
              h('button', { className: 'kbm-btn kbm-btn-sm kbm-btn-outline', 'data-kfl': 'reessayer', onClick: () => { setErreur(null); refresh() } }, m('kfl.reessayer')))
            : (status === null && erreur === null && skelHelper() !== null)
            ? skelHelper().wrap(m('kfl.liste'), 'kfl-liste', [0, 1, 2].map((i) => h('div', { className: 'kfl-mod kb-sk-row', key: 'sk' + i },
              skelHelper().bone(10, 10, 'round'), skelHelper().bone(i % 2 === 0 ? '46%' : '36%', 13))))
            : models.length === 0
            ? h('p', { className: 'kfl-note' }, catalogOk === false && status !== null && status.catalogError
              ? m('kfl.catalogue.err', { err: String(status.catalogError) })
              : m('kfl.vide'))
            : h('div', { className: 'kfl-liste' }, models.map((id) => h('div', { className: 'kfl-mod', key: id },
              h('span', { className: 'kbm-dot', 'data-state': locked ? 'error' : 'done' }),
              h('span', { className: 'kfl-mod-nom', title: id }, id)))),

          h('label', { className: 'kfl-accuse' },
            h('input', { type: 'checkbox', checked: ack, onChange: (e) => setAck(e.target.checked) }),
            h('span', null, m('kfl.accuse'))),

          h('div', { className: 'kfl-actions' },
            wired === true
              ? h('button', { className: 'kbm-btn kbm-btn-md kbm-btn-outline', disabled: busy !== null, onClick: deconnecter },
                Ic('trash', 14), busy === 'connect' ? m('kfl.encours') : m('kfl.deconnecter'))
              : h('button', { className: 'kbm-btn kbm-btn-md kbm-btn-primary', disabled: busy !== null || ack !== true || models.length === 0 || locked, title: locked ? m('kfl.tier.locked') : undefined, 'data-kfl': 'connecter', onClick: connecter },
                Ic('link', 14), busy === 'connect' ? m('kfl.encours') : m('kfl.connecter'))),

          status !== null && status.state && status.state.autoEnabled === true
            ? h('p', { className: 'kfl-note' }, m('kfl.auto')) : null,
          h('p', { className: 'kfl-note' }, m('kfl.relance')),
          erreur !== null && status !== null ? h('p', { className: 'kfl-erreur' }, erreur) : null)
      }

      return {
        inject: ['remote'],
        apply(ctx) {
          styles.insert(KBM_CSS, '@local/kybernos-free-llms')
          styles.insert(KFL_CSS, '@local/kybernos-free-llms')
          // One door, inside Settings › AI provider and models (owner decision 2026-12-07): the « Free models » tab of that page draws this
          // panel when it finds it here. Switching the bundle off takes the seam, so the tab goes with it.
          ctx.effect(() => {
            const seam = { v: 1, Panel, label: () => m('kfl.page.titre') }
            try { window.__KB_FREE_LLMS__ = seam } catch (e) { return undefined }
            try { window.dispatchEvent(new Event('kybernos-free-llms:ready')) } catch (e) { /* no window events */ }
            return () => { try { if (window.__KB_FREE_LLMS__ === seam) delete window.__KB_FREE_LLMS__ } catch (e) { /* window gone */ } }
          }, 'free-llms: the « Free models » tab of Settings › AI provider and models')
        },
      }
    } catch (bootError) {
      try { console.error('[kybernos-free-llms] load failed — plugin disabled, GUI preserved', bootError) } catch (e2) { /* no console */ }
      return { apply() { /* plugin disabled after load error */ } }
    }
  },
})
