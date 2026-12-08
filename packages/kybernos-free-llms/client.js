// ═══════════════════════════════════════════════════════════════════════════
// @local/kybernos-free-llms — client: the « Free models » panel, drawn as the Free models tab of Settings › AI Providers and Models
// (published on window.__KB_FREE_LLMS__).
//
// It lists the free models of the signed-in Kybernos Cloud catalogue (Vercel AI Gateway's no-charge models) and makes one the default
// after the person accepts that their providers may keep prompts. The OpenCode free gateway that used to sit below was removed on
// 2026-12-07 (OpenCode keeps its free models to its own tool); the person's own free keys are under it, drawn by kybernos-models.
// ═══════════════════════════════════════════════════════════════════════════
window.__ModuleLoader__.load({
  id: '@local/kybernos-free-llms',
  factory(require) {
    try {
      const React = require('react')
      const h = React.createElement

      // ── i18n minimal (fr first, en fallback) ─────────────────────────────
      const KB_M_T = {
        'kfl.titre': { fr: 'Free LLMs', en: 'Free LLMs' },
        'kfl.soustitre': { fr: 'Des modèles gratuits : ceux de Kybernos Cloud, et ceux que tu branches avec ta propre clé gratuite.', en: 'Free models: Kybernos Cloud’s, and the ones you plug in with a free key of your own.' },
        'kfl.encours': { fr: 'Connexion…', en: 'Connecting…' },
        'kfl.accuse': { fr: 'J’ai compris que mes prompts peuvent être conservés.', en: 'I understand my prompts may be retained.' },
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
        ".kfl-cloud { margin: 0 0 20px; }\n" +
        ".kfl-accord { margin: 0 0 12px; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: 10px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-secondary); max-height: 180px; overflow: auto; }\n" +
        ".kfl-accord p { margin: 4px 0 0; white-space: pre-wrap; }\n" +
        ".kfl-section { margin: 0 0 8px; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-tertiary); }\n" +
        ".kfl-liste { display: flex; flex-direction: column; gap: 6px; margin: 0 0 12px; }\n" +
        ".kfl-mod { display: flex; align-items: center; gap: 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); padding: 10px 12px; }\n" +
        ".kfl-mod-nom { flex: 1; min-width: 0; font-family: var(--ds-font-family-code, monospace); font-size: 13px; color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n" +
        ".kfl-accuse { display: flex; align-items: flex-start; gap: 8px; margin: 0 0 12px; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-secondary); cursor: pointer; }\n" +
        ".kfl-accuse input { flex: none; width: 16px; height: 16px; margin: 2px 0 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }\n" +
        ".kfl-note { margin: 6px 0 0; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }\n" +
        ".kfl-erreur { margin: 8px 0 0; font-size: 13px; line-height: 1.5; color: var(--dsw-alias-state-error-primary); }\n" +
        ".kfl-bandeau { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0 0 12px; padding: 10px 12px; border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-warn-primary) 35%, transparent); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 8%, transparent); font-size: 13px; line-height: 1.5; color: var(--dsw-alias-label-primary); }\n" +
        ".kfl-bandeau > span { flex: 1; min-width: 220px; }\n";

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
      // True where the Suite's « ? » card (window.__KB_HELP__.Help) does not exist: only then is the page's description drawn under its title (it lives in the card otherwise). Read at render time, never at load.
      const helpAbsent = () => { try { return !(typeof window !== 'undefined' && window.__KB_HELP__ && window.__KB_HELP__.Help) } catch (e) { return true } }
      /** The page's head: its title and its « ? » through the Suite's Title (one style for every page title, the button right after the text); the bare title where the Suite is not there. */
      const pageHead = (props) => { try { if (window.__KB_HELP__ && window.__KB_HELP__.Title) return h(window.__KB_HELP__.Title, props) } catch (e) { /* the bare title below */ } return h(props.as || 'h2', { className: 'kbhp-title' + (props.className ? ' ' + props.className : '') }, props.title, props.after) }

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
      const Panel = () => h('div', { className: 'kfl-root', 'data-kfl': 'panneau' },
        h('div', { className: 'kfl-head' },
          pageHead({ id: 'kybernos-free-llms', lead: m('kfl.soustitre'), title: m('kfl.titre'), className: 'kfl-titre' }),
          // The description lives in the « ? » card (`lead`); it stays under the title only where the Suite's Help does not exist.
          helpAbsent() ? h('p', { className: 'kfl-soustitre' }, m('kfl.soustitre')) : null),
        h(CloudFree, null))

      return {
        inject: ['remote'],
        apply(ctx) {
          styles.insert(KBM_CSS, '@local/kybernos-free-llms')
          styles.insert(KFL_CSS, '@local/kybernos-free-llms')
          // One door, inside Settings › AI Providers and Models (owner decision 2026-12-07): the « Free models » tab of that page draws this
          // panel when it finds it here. Switching the bundle off takes the seam, so the tab goes with it.
          ctx.effect(() => {
            const seam = { v: 1, Panel, label: () => m('kfl.page.titre') }
            try { window.__KB_FREE_LLMS__ = seam } catch (e) { return undefined }
            try { window.dispatchEvent(new Event('kybernos-free-llms:ready')) } catch (e) { /* no window events */ }
            return () => { try { if (window.__KB_FREE_LLMS__ === seam) delete window.__KB_FREE_LLMS__ } catch (e) { /* window gone */ } }
          }, 'free-llms: the « Free models » tab of Settings › AI Providers and Models')
        },
      }
    } catch (bootError) {
      try { console.error('[kybernos-free-llms] load failed — plugin disabled, GUI preserved', bootError) } catch (e2) { /* no console */ }
      return { apply() { /* plugin disabled after load error */ } }
    }
  },
})
